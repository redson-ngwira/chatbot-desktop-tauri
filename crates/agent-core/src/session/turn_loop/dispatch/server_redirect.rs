//! Dev-server shape detection for shell dispatch: long-running
//! server commands are redirected to the start_dev_server tool
//! instead of blocking the bounded shell (see dispatch_shell).

use redchats_shell_command::split_words;

/// Long-running dev-server shape detector: commands that never exit
/// on their own (runserver, vite, npm run dev, …). Routed to the
/// dedicated start_dev_server tool, which runs host-side, waits for
/// the port, and opens the Browser preview — instead of blocking
/// the shell until its timeout kills it (the #1 agent hang).
pub(super) fn redirect_for(command: &str) -> Option<String> {
    let words = split_words(command).ok()?;
    if words.is_empty() {
        return None;
    }
    let base = |w: &str| w.rsplit('/').next().unwrap_or(w).to_lowercase();
    let prog = base(&words[0]);
    let args: Vec<&str> = words[1..].iter().map(String::as_str).collect();
    let self_server = matches!(
        prog.as_str(),
        "runserver" | "serve" | "vite" | "nodemon" | "http-server" | "live-server" | "browser-sync"
    );
    let arg_server = args.iter().any(|a| *a == "runserver")
        || (matches!(prog.as_str(), "npm" | "pnpm" | "yarn" | "bun" | "deno")
            && (matches!(args.first().copied(), Some("serve" | "dev" | "start"))
                || (args.first() == Some(&"run")
                    && matches!(args.get(1).copied(), Some("dev" | "serve" | "start" | "watch")))))
        || (prog == "next" && args.first() == Some(&"dev"));
    if !self_server && !arg_server {
        return None;
    }
    let port = extract_port(&words);
    let call = serde_json::json!({
        "program": words[0],
        "args": words[1..],
        "port": port.unwrap_or(8000),
    });
    let port_note = if port.is_some() {
        String::new()
    } else {
        " (8000 shown — pass the server's actual port)".to_owned()
    };
    Some(format!(
        "This command starts a long-running dev server, which never exits: through the shell it would block until the timeout kills it. Use the start_dev_server tool instead: {call}{port_note}. It runs on the host unsandboxed, waits for the port, opens the Browser preview, and returns the URL."
    ))
}

fn extract_port(words: &[String]) -> Option<u16> {
    let valid = |p: u32| (1024..=65535).contains(&p).then_some(p as u16);
    for (i, token) in words.iter().enumerate() {
        if let Some(value) = token.strip_prefix("--port=")
            && let Ok(p) = value.parse::<u32>()
            && let Some(port) = valid(p)
        {
            return Some(port);
        }
        if (token == "--port" || token == "-p")
            && let Some(next) = words.get(i + 1)
            && let Ok(p) = next.parse::<u32>()
            && let Some(port) = valid(p)
        {
            return Some(port);
        }
        if let Some((_, suffix)) = token.rsplit_once(':')
            && let Ok(p) = suffix.parse::<u32>()
            && let Some(port) = valid(p)
        {
            return Some(port);
        }
    }
    None
}

