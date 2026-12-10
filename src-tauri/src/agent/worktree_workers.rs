//! Private checkouts and reviewed patch transfer for delegated implementation.

use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
    sync::{Arc, Mutex, atomic::{AtomicU64, Ordering}},
    time::{SystemTime, UNIX_EPOCH},
};

use redchats_agent_core::tools::handlers::{WorkerAllocator, WorkerWorkspace};
use serde::{Deserialize, Serialize};
use redchats_code_core::paths::sha256_hex;
use tauri::{AppHandle, Emitter, Manager, Webview};

const MAX_PATCH_BYTES: usize = 256 * 1024;
const MAX_WORKTREES: usize = 16;
static SEQUENCE: AtomicU64 = AtomicU64::new(1);
static FOREGROUND_APPLY: Mutex<()> = Mutex::new(());

#[derive(Deserialize, Serialize)]
struct WorkerRecord {
    root: PathBuf,
    checkout: PathBuf,
    base: String,
    source_ref: String,
    parent_session: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WorkerPatch {
    diff: String,
    digest: String,
    applied: bool,
    target: String,
}

pub(crate) fn allocator(home: PathBuf) -> WorkerAllocator {
    Arc::new(move |root, parent| create(&home, root, parent))
}

fn create(home: &Path, root: &Path, parent_session: &str) -> Result<WorkerWorkspace, String> {
    let root = root.canonicalize().map_err(|_| "Workspace is unavailable.")?;
    let top = git_text(&root, &["rev-parse", "--show-toplevel"])?;
    if Path::new(&top).canonicalize().ok().as_ref() != Some(&root) {
        return Err("Open the repository root to delegate worktree edits.".into());
    }
    let base = git_text(&root, &["rev-parse", "--verify", "HEAD^{commit}"])?;
    if !matches!(base.len(), 40 | 64) || !base.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Commit the initial repository state before delegating edits.".into());
    }
    let source_ref = source_ref(&root)?;
    let home = managed_home(home)?;
    let limit = fs::read_dir(&home).map_err(|_| "Could not inspect managed worktrees.")?
        .flatten().filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir())).count();
    if limit >= MAX_WORKTREES {
        return Err("The managed worktree limit was reached. Remove completed worktrees before delegating more edits.".into());
    }
    let token = new_token()?;
    let directory = home.join(&token);
    fs::create_dir(&directory).map_err(|_| "Could not reserve a worker worktree.")?;
    let checkout = directory.join("checkout");
    let branch = format!("redchats/worker-{token}");
    let spec = redchats_git_utils::worktrees::worktree_add_argv(&root, &checkout, &branch, Some(&base))
        .map_err(|error| error.to_string())?;
    let args = spec.args.iter().map(String::as_str).collect::<Vec<_>>();
    let hooks = directory.join("disabled-hooks");
    let no_hooks = format!("core.hooksPath={}", hooks.display());
    let mut command = git(&root);
    command.args(["-c", &no_hooks]).args(&args);
    if let Err(error) = checked(&mut command, "Could not create the worker worktree") {
        let _ = fs::remove_dir(&directory);
        return Err(error);
    }
    let record = WorkerRecord {
        root, checkout: checkout.clone(), base, source_ref, parent_session: parent_session.to_owned(),
    };
    let contents = serde_json::to_vec(&record).map_err(|_| "Could not record the worker checkout.")?;
    fs::write(directory.join("worker.json"), contents).map_err(|_| {
        format!("The worker checkout exists at {} but could not be recorded.", checkout.display())
    })?;
    Ok(WorkerWorkspace { root: checkout, review_id: token })
}

fn managed_home(home: &Path) -> Result<PathBuf, String> {
    fs::create_dir_all(home).map_err(|_| "Could not create the managed worktree folder.")?;
    let metadata = fs::symlink_metadata(home).map_err(|_| "Managed worktree folder is unavailable.")?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Managed worktree storage must be a real directory.".into());
    }
    home.canonicalize().map_err(|_| "Managed worktree folder is unavailable.".into())
}

fn new_token() -> Result<String, String> {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "System clock is unavailable.")?;
    Ok(format!("{:x}-{:x}-{:x}", now.as_nanos(), std::process::id(), SEQUENCE.fetch_add(1, Ordering::Relaxed)))
}

fn load(home: &Path, token: &str) -> Result<(PathBuf, WorkerRecord), String> {
    if token.is_empty() || token.len() > 80
        || !token.bytes().all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
        || token.starts_with('-')
    {
        return Err("The worktree reference is invalid.".into());
    }
    let directory = managed_home(home)?.join(token);
    let directory_canonical = directory.canonicalize().map_err(|_| "The worker worktree is unavailable.")?;
    if directory_canonical != directory {
        return Err("The worker directory moved.".into());
    }
    let checkout = directory.join("checkout");
    let manifest = directory.join("worker.json");
    let info = fs::symlink_metadata(&manifest).map_err(|_| "The worker record is unavailable.")?;
    if !info.is_file() || info.len() > 16 * 1024 {
        return Err("The worker record is invalid.".into());
    }
    let record: WorkerRecord = serde_json::from_slice(&fs::read(manifest).map_err(|_| "The worker record is unreadable.")?)
        .map_err(|_| "The worker record is invalid.")?;
    if checkout.canonicalize().ok().as_ref() != Some(&checkout)
        || record.checkout != checkout
        || record.root.canonicalize().ok().as_ref() != Some(&record.root)
        || !matches!(record.base.len(), 40 | 64)
        || !record.base.bytes().all(|byte| byte.is_ascii_hexdigit())
    {
        return Err("The worker or parent workspace moved or is unavailable.".into());
    }
    Ok((directory, record))
}

fn git(root: &Path) -> Command {
    let mut command = Command::new("git");
    command.current_dir(root).arg("--no-pager").stdin(Stdio::null());
    for variable in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"] {
        command.env_remove(variable);
    }
    command.env("GIT_TERMINAL_PROMPT", "0");
    command
}

fn checked(command: &mut Command, failure: &str) -> Result<Output, String> {
    let output = command.output().map_err(|error| format!("{failure}: {error}"))?;
    if output.status.success() {
        Ok(output)
    } else {
        let detail: String = String::from_utf8_lossy(&output.stderr).chars()
            .filter(|ch| *ch == '\n' || !ch.is_control()).take(480).collect();
        Err(format!("{failure}. {}", detail.trim()))
    }
}

fn git_text(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = checked(git(root).args(args), "Git could not read the repository")?;
    String::from_utf8(output.stdout).map(|text| text.trim_end().to_owned())
        .map_err(|_| "Git returned a path that is not UTF-8.".into())
}

fn source_ref(root: &Path) -> Result<String, String> {
    git_text(root, &["symbolic-ref", "-q", "HEAD"])
        .or_else(|_| git_text(root, &["rev-parse", "--verify", "HEAD"]))
}

fn patch(directory: &Path, record: &WorkerRecord) -> Result<WorkerPatch, String> {
    let index = directory.join(format!("review-index-{}", new_token()?));
    let command = || {
        let mut command = git(&record.checkout);
        command.env("GIT_INDEX_FILE", &index);
        command
    };
    let result = (|| {
        checked(command().args(["read-tree", record.base.as_str()]), "Could not stage the review snapshot")?;
        checked(command().args(["add", "-A", "--", "."]), "Could not collect worker changes")?;
        let output = checked(command().args([
            "diff", "--cached", "--binary", "--no-ext-diff", "--no-textconv", record.base.as_str(), "--", ".",
        ]), "Could not read the worker diff")?;
        if output.stdout.len() > MAX_PATCH_BYTES {
            return Err("The patch exceeds the in-app review limit. The changes remain in the worker checkout.".into());
        }
        let digest = sha256_hex(&output.stdout);
        let diff = String::from_utf8(output.stdout).map_err(|_| "The patch contains unsupported text. Review it from the worker checkout.")?;
        let applied = fs::read_to_string(directory.join("applied")).is_ok_and(|value| value == digest);
        Ok(WorkerPatch { diff, digest, applied, target: record.root.to_string_lossy().into_owned() })
    })();
    let _ = fs::remove_file(index);
    result
}

pub(crate) fn home(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|path| path.join("agent-worktrees")).map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn code_review_worker_changes(webview: Webview, app: AppHandle, review_id: String) -> Result<WorkerPatch, String> {
    main_only(&webview)?;
    let home = home(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (directory, record) = load(&home, &review_id)?;
        patch(&directory, &record)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn code_apply_worker_changes(
    webview: Webview, app: AppHandle, review_id: String, digest: String,
) -> Result<(), String> {
    main_only(&webview)?;
    let home = home(&app)?;
    let state = app.state::<super::state::AgentState>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _apply = FOREGROUND_APPLY.lock().map_err(|_| "Worktree integration is unavailable.")?;
        let (directory, record) = load(&home, &review_id)?;
        let active = state.turn_requests.lock().map_err(|_| "Agent turn state is unavailable.")?;
        if active.contains(&record.parent_session) {
            return Err("Wait until the parent Agent turn finishes before applying its worker changes.".into());
        }
        if source_ref(&record.root)? != record.source_ref {
            return Err("The parent checkout changed branches. Return to the original branch before applying.".into());
        }
        let snapshot = patch(&directory, &record)?;
        if snapshot.digest != digest || snapshot.diff.is_empty() || snapshot.applied {
            return Err("The worker patch changed, is empty, or has already been applied. Refresh the review.".into());
        }
        let patch_path = directory.join(format!("review-{}.patch", new_token()?));
        fs::write(&patch_path, snapshot.diff).map_err(|_| "Could not save the reviewed patch.")?;
        let result = (|| {
            checked(git(&record.root).args(["apply", "--check", "--"]).arg(&patch_path),
                "The patch conflicts with current workspace changes")?;
            checked(git(&record.root).args(["apply", "--"]).arg(&patch_path),
                "The workspace changed before the patch could be applied")?;
            fs::write(directory.join("applied"), digest)
                .map_err(|_| "The patch was applied but its review status could not be saved.")?;
            let _ = app.emit("code:files-changed", serde_json::json!({ "paths": [] }));
            Ok(())
        })();
        let _ = fs::remove_file(patch_path);
        result
    }).await.map_err(|error| error.to_string())?
}

fn main_only(webview: &Webview) -> Result<(), String> {
    if webview.label() == "main" { Ok(()) } else { Err("Open worktree review in the main desktop window.".into()) }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ManagedWorktree {
    id: String,
    repository: String,
    checkout: String,
    applied: bool,
}

#[tauri::command]
pub(crate) async fn code_managed_worktrees(webview: Webview, app: AppHandle) -> Result<Vec<ManagedWorktree>, String> {
    main_only(&webview)?;
    let home = home(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if !home.exists() {
            return Ok(Vec::new());
        }
        let mut rows = Vec::new();
        for entry in fs::read_dir(&home).map_err(|error| error.to_string())?.flatten() {
            let Some(id) = entry.file_name().into_string().ok() else { continue };
            let Ok((directory, record)) = load(&home, &id) else { continue };
            rows.push(ManagedWorktree {
                id,
                repository: record.root.to_string_lossy().into_owned(),
                checkout: record.checkout.to_string_lossy().into_owned(),
                applied: directory.join("applied").is_file(),
            });
        }
        rows.sort_by(|a, b| b.id.cmp(&a.id));
        Ok(rows)
    }).await.map_err(|error| error.to_string())?
}
