//! Agent-owned development servers. Processes use the terminal lifecycle but
//! have a separate owner scope and receive no input from the model.

use std::{
    collections::HashMap,
    env, fs,
    net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream},
    path::{Path, PathBuf},
    sync::Mutex,
    thread,
    time::{Duration, Instant},
};

use redchats_agent_core::{client::DevServerResult, session::turn_loop::TurnCancel};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, Webview};
use url::Url;

use crate::terminal::{TerminalRegistry, PhaseView, SessionId};
use super::{PreviewStore, origin_of, webview::agent::approval::confirm};

const READY_EVENT: &str = "code:dev-preview-ready";
const STARTUP_LIMIT: Duration = Duration::from_secs(25);

#[derive(Default)]
pub(crate) struct DevServers(Mutex<HashMap<String, Server>>);

#[derive(Clone)]
struct Server {
    terminal: SessionId,
    owner: String,
    root: PathBuf,
    address: SocketAddr,
    preview: DevPreview,
    ready: bool,
    attach_until: Instant,
    attached: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DevPreview {
    session_id: String,
    url: String,
    id: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct StartRequest {
    program: String,
    #[serde(default)]
    args: Vec<String>,
    port: u16,
    directory: Option<String>,
}

pub(crate) fn start_for_agent(
    app: &AppHandle,
    session_id: &str,
    workspace: &Path,
    arguments: &str,
    cancel: &TurnCancel,
) -> Result<DevServerResult, String> {
    let servers = app.state::<DevServers>();
    let terminal = app.state::<TerminalRegistry>();
    let previews = app.state::<PreviewStore>();
    let request = parse_request(arguments)?;
    let root = workspace.canonicalize().map_err(|_| "Open a project folder first.")?;
    let cwd = root.join(request.directory.as_deref().unwrap_or(".")).canonicalize()
        .map_err(|_| "The server directory does not exist.")?;
    if !cwd.is_dir() || !cwd.starts_with(&root) {
        return Err("The server directory must be inside the selected workspace.".into());
    }
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), request.port);
    if let Some(server) = lookup(&servers, &terminal, session_id)? {
        if server.address == address && server.ready && reachable(address) {
            return open_ready(app, &previews, &server.preview, cancel);
        }
        return Err("This conversation already has a development server. Stop it in Browser before starting another.".into());
    }
    if reachable(address) {
        return Err("That local port already serves another process. Reuse it from Browser or choose an unused port.".into());
    }
    let (program, args) = server_invocation(&request.program, request.args)?;
    let url = format!("http://{address}/");
    let command = serde_json::to_string(&args).map_err(|_| "Invalid command arguments.")?;
    let approve = format!("Start {} {} in {} and open its preview?", program.display(), command, cwd.display());
    confirm(app, &previews, session_id, url.clone(), approve, cancel, || true)?;
    if cancel.is_cancelled() || reachable(address) {
        return Err("The launch was cancelled or the requested port is already in use.".into());
    }
    let owner = format!("dev-preview:{session_id}");
    let server = {
        let mut jobs = servers.0.lock().map_err(|_| "Development server registry is unavailable.")?;
        if jobs.values().any(|job| job.address == address) || jobs.contains_key(session_id) {
            return Err("That port or conversation already has a managed server.".into());
        }
        let id = terminal.start_preview_process(&owner, &cwd, &program, &args)
            .map_err(|error| format!("Could not start the development server: {error}"))?;
        let server = Server {
            preview: DevPreview { session_id: session_id.to_owned(), url, id: id.wire() },
            terminal: id, owner, root: cwd, address, ready: false,
            attach_until: Instant::now() + Duration::from_secs(300),
            attached: false,
        };
        jobs.insert(session_id.to_owned(), server.clone());
        server
    };
    let startup = wait_for_port(&terminal, &server, cancel);
    if let Err(error) = startup {
        let _ = stop(&servers, &terminal, session_id, &server.preview.id);
        return Err(error);
    }
    {
        let mut jobs = servers.0.lock().map_err(|_| "Development server registry is unavailable.")?;
        let job = jobs.get_mut(session_id).filter(|job| job.preview.id == server.preview.id)
            .ok_or("The development server was stopped.")?;
        job.ready = true;
    }
    open_ready(app, &previews, &server.preview, cancel)
}

fn parse_request(arguments: &str) -> Result<StartRequest, String> {
    if arguments.len() > 4096 {
        return Err("The server command is too long.".into());
    }
    let request: StartRequest = serde_json::from_str(arguments)
        .map_err(|_| "Provide a server executable, argument array, and explicit local port.")?;
    let bare_executable = !request.program.is_empty() && request.program.len() <= 80
        && request.program.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
        && request.program.as_bytes()[0].is_ascii_alphanumeric();
    if !bare_executable || request.port < 1024 || request.args.len() > 24
        || request.args.iter().any(|arg| arg.chars().any(char::is_control))
        || request.directory.as_deref().is_some_and(|dir| Path::new(dir).is_absolute()
            || dir.chars().any(char::is_control))
    {
        return Err("Use a named executable, a workspace-relative directory, and a local port from 1024 to 65535.".into());
    }
    let verb = request.program.to_ascii_lowercase();
    if matches!(verb.trim_end_matches(".exe"), "sh" | "bash" | "zsh" | "fish" | "cmd" | "powershell" | "pwsh") {
        return Err("Provide the project's server executable and arguments directly.".into());
    }
    Ok(request)
}

fn resolve_program(program: &str) -> Result<PathBuf, String> {
    let path = env::var_os("PATH").ok_or("The desktop environment has no executable search path.")?;
    for entry in env::split_paths(&path).filter(|entry| entry.is_absolute()) {
        let candidate = entry.join(program);
        if candidate.is_file() {
            return fs::canonicalize(candidate).map_err(|_| "Could not resolve the server executable.".into());
        }
        #[cfg(windows)]
        for extension in ["exe", "cmd", "bat"] {
            let candidate = entry.join(format!("{program}.{extension}"));
            if candidate.is_file() {
                return fs::canonicalize(candidate).map_err(|_| "Could not resolve the server executable.".into());
            }
        }
    }
    Err(format!("Could not find {program} on the desktop PATH."))
}

fn server_invocation(name: &str, args: Vec<String>) -> Result<(PathBuf, Vec<String>), String> {
    let program = resolve_program(name)?;
    #[cfg(windows)]
    if program.extension().and_then(|value| value.to_str()).is_some_and(|value| {
        value.eq_ignore_ascii_case("cmd") || value.eq_ignore_ascii_case("bat")
    }) {
        let shim = program.file_stem().and_then(|value| value.to_str()).unwrap_or_default().to_ascii_lowercase();
        let relative = match shim.as_str() {
            "npm" => "node_modules/npm/bin/npm-cli.js",
            "pnpm" => "node_modules/pnpm/bin/pnpm.cjs",
            "yarn" => "node_modules/yarn/bin/yarn.js",
            _ => return Err("This Windows command is a batch wrapper. Choose the runtime executable directly.".into()),
        };
        let entry = program.parent().ok_or("The package manager installation is unavailable.")?.join(relative);
        if !entry.is_file() {
            return Err("Could not resolve the Windows package manager entry point. Use its runtime executable directly.".into());
        }
        let entry = entry.into_os_string().into_string().map_err(|_| "The package manager path is not UTF-8.")?;
        let arguments = std::iter::once(entry).chain(args).collect();
        return Ok((resolve_program("node.exe")?, arguments));
    }
    Ok((program, args))
}

fn reachable(address: SocketAddr) -> bool {
    TcpStream::connect_timeout(&address, Duration::from_millis(150)).is_ok()
}

fn alive(terminal: &TerminalRegistry, server: &Server) -> bool {
    terminal.list(&server.owner, &server.root).into_iter().any(|info| {
        info.id == server.terminal && matches!(info.phase, PhaseView::Alive)
    })
}

fn lookup(
    servers: &DevServers, terminal: &TerminalRegistry, conversation: &str,
) -> Result<Option<Server>, String> {
    let mut jobs = servers.0.lock().map_err(|_| "Development server registry is unavailable.")?;
    jobs.retain(|_, server| alive(terminal, server));
    Ok(jobs.get(conversation).cloned())
}

fn wait_for_port(terminal: &TerminalRegistry, server: &Server, cancel: &TurnCancel) -> Result<(), String> {
    let deadline = Instant::now() + STARTUP_LIMIT;
    while Instant::now() < deadline {
        if cancel.is_cancelled() {
            return Err("Development server startup cancelled.".into());
        }
        if !alive(terminal, server) {
            return Err("The development server process exited before opening its port.".into());
        }
        if reachable(server.address) {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(150));
    }
    Err("The development server did not open the requested loopback port within 25 seconds.".into())
}

fn open_ready(app: &AppHandle, previews: &PreviewStore, preview: &DevPreview, cancel: &TurnCancel) -> Result<DevServerResult, String> {
    app.emit_to("main", READY_EVENT, preview).map_err(|_| "The server started but the Browser pane could not be opened.")?;
    let deadline = Instant::now() + Duration::from_secs(6);
    while !cancel.is_cancelled() && Instant::now() < deadline {
        if super::webview::agent::inspection_available_at(previews, &preview.session_id, &preview.url) {
            // Attach a page snapshot so the agent sees the rendered
            // result (including error pages) in this tool result and
            // can fix what it finds instead of reporting blind.
            let snapshot = super::webview::inspect_for_agent(previews, &preview.session_id)
                .map(|text| {
                    let compact: String = text.split_whitespace().collect::<Vec<_>>().join(" ");
                    let excerpt: String = compact.chars().take(900).collect();
                    format!("\nInitial page snapshot: {excerpt}")
                })
                .unwrap_or_default();
            return Ok(DevServerResult {
                url: preview.url.clone(),
                detail: format!("Development server is running at {} and attached to Browser. Inspect the page and test the main routes before reporting done; fix errors you find.{snapshot}", preview.url),
            });
        }
        thread::sleep(Duration::from_millis(150));
    }
    Ok(DevServerResult {
        url: preview.url.clone(),
        detail: format!("Development server is running at {}. Browser access is pending. The server stays available from this conversation.", preview.url),
    })
}

/// Stop this conversation's dev server for the agent
/// (`stop_dev_server` tool): the same registry stop the Browser
/// pane's Stop button uses, reported as a tool result detail.
pub(crate) fn stop_for_agent(app: &AppHandle, session_id: &str) -> Result<String, String> {
    let servers = app.state::<DevServers>();
    let terminal = app.state::<TerminalRegistry>();
    let job = lookup(&servers, &terminal, session_id)?
        .filter(|job| job.ready)
        .ok_or("This conversation has no running development server to stop.")?;
    let url = job.preview.url.clone();
    stop(&servers, &terminal, session_id, &job.preview.id)?;
    Ok(format!("Development server at {url} stopped."))
}

fn stop(servers: &DevServers, terminal: &TerminalRegistry, session_id: &str, id: &str) -> Result<(), String> {
    let mut jobs = servers.0.lock().map_err(|_| "Development server registry is unavailable.")?;
    let server = jobs.get(session_id).filter(|server| server.preview.id == id)
        .ok_or("This development server is no longer active.")?;
    if terminal.close(&server.owner, &server.terminal).ok() == Some(crate::terminal::CloseOutcome::Draining) {
        let _ = terminal.close(&server.owner, &server.terminal);
    }
    jobs.remove(session_id);
    Ok(())
}

#[tauri::command]
pub(crate) fn code_dev_preview_status(
    webview: Webview, servers: State<'_, DevServers>, terminal: State<'_, TerminalRegistry>, session_id: String,
) -> Result<Option<DevPreview>, String> {
    require_main(&webview)?;
    Ok(lookup(&servers, &terminal, &session_id)?.filter(|job| job.ready).map(|job| job.preview))
}

#[tauri::command]
pub(crate) fn code_stop_dev_preview(
    webview: Webview, servers: State<'_, DevServers>, terminal: State<'_, TerminalRegistry>,
    session_id: String, id: String,
) -> Result<(), String> {
    require_main(&webview)?;
    stop(&servers, &terminal, &session_id, &id)
}

#[tauri::command]
pub(crate) async fn code_attach_dev_preview(
    webview: Webview, app: AppHandle, session_id: String, id: String, owner: String,
    project: String, preview_id: String, expected_url: String,
) -> Result<(), String> {
    require_main(&webview)?;
    let servers = app.state::<DevServers>();
    let terminals = app.state::<TerminalRegistry>();
    let mut jobs = servers.0.lock().map_err(|_| "Development server registry is unavailable.")?;
    let job = jobs.get_mut(&session_id)
        .filter(|job| job.preview.id == id && job.ready && alive(&terminals, job)
            && (job.attached || job.attach_until > Instant::now()))
        .ok_or("Automatic browser access expired. Use Allow Agent inspection to share the open page.")?;
    // Sliding window: re-attaching (pane reopen/remount) renews the
    // grant instead of failing it — an already-attached preview must
    // never report "expired" to the user.
    job.attach_until = Instant::now() + Duration::from_secs(300);
    let url = Url::parse(&expected_url).map_err(|_| "The preview address is invalid.")?;
    let approved = Url::parse(&job.preview.url).map_err(|_| "The server address is invalid.")?;
    if origin_of(&url) != origin_of(&approved) || url.query().is_some() || url.fragment().is_some() {
        return Err("The preview navigated away from the approved server address.".into());
    }
    super::webview::set_agent_inspection(
        &app.state::<PreviewStore>(), &owner, Path::new(&project), &preview_id, &expected_url, session_id, true,
    )?;
    job.attached = true;
    Ok(())
}

fn require_main(webview: &Webview) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("Manage development servers from the main desktop window.".into());
    }
    Ok(())
}
