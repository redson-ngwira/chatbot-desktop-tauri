use super::output::{CommandOutput, Stream, emit};
use std::{
    io::Read,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};
use tauri::ipc::Channel;

const OUTPUT_LIMIT: usize = 48 * 1024;
const RETAINED: usize = 7_000;
const TIMEOUT: Duration = Duration::from_secs(120);
const PATH: &str = "/usr/local/go/bin:/usr/bin:/bin:/usr/local/bin";

fn sandbox() -> Command {
    let mut command = Command::new("/usr/bin/bwrap");
    command.env_clear().args([
        "--unshare-all",
        "--unshare-user",
        "--unshare-pid",
        "--unshare-net",
        "--die-with-parent",
        "--new-session",
        "--cap-drop",
        "ALL",
        "--clearenv",
        "--ro-bind",
        "/usr",
        "/usr",
        "--ro-bind-try",
        "/lib",
        "/lib",
        "--ro-bind-try",
        "/lib64",
        "/lib64",
        "--ro-bind-try",
        "/bin",
        "/bin",
        "--dev",
        "/dev",
        "--proc",
        "/proc",
        "--size",
        "268435456",
        "--tmpfs",
        "/tmp",
        "--setenv",
        "PATH",
        PATH,
        "--setenv",
        "HOME",
        "/tmp",
        "--setenv",
        "TMPDIR",
        "/tmp",
        "--setenv",
        "GOCACHE",
        "/tmp/go-cache",
        "--setenv",
        "GOPATH",
        "/tmp/go",
        "--setenv",
        "GOPROXY",
        "off",
        "--setenv",
        "GOSUMDB",
        "off",
        "--setenv",
        "GOTOOLCHAIN",
        "local",
        "--setenv",
        "CARGO_HOME",
        "/tmp/cargo",
        "--setenv",
        "CARGO_TARGET_DIR",
        "/tmp/cargo-target",
        "--setenv",
        "PYTHONDONTWRITEBYTECODE",
        "1",
    ]);
    command
}

pub fn available() -> bool {
    sandbox()
        .args(["--", "/usr/bin/true"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()
        .is_some_and(|mut child| {
            wait(
                &mut child,
                &AtomicBool::new(false),
                &AtomicBool::new(false),
                Duration::from_secs(3),
            )
            .is_ok_and(|status| status.success())
        })
}

fn wait(
    child: &mut Child,
    cancel: &AtomicBool,
    exceeded: &AtomicBool,
    timeout: Duration,
) -> Result<std::process::ExitStatus, String> {
    let started = Instant::now();
    loop {
        let reason = if cancel.load(Ordering::Relaxed) {
            Some("Project command cancelled.")
        } else if exceeded.load(Ordering::Relaxed) {
            Some("Project command exceeded the output limit.")
        } else if started.elapsed() >= timeout {
            Some("Project command reached its time limit.")
        } else {
            None
        };
        if let Some(reason) = reason {
            let _ = child.kill();
            let _ = child.wait();
            return Err(reason.into());
        }
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) => thread::sleep(Duration::from_millis(35)),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Could not observe the check: {error}"));
            }
        }
    }
}

fn capture(
    mut input: impl Read,
    exceeded: &AtomicBool,
    output: &Option<Channel<CommandOutput>>,
    stream: Stream,
) -> String {
    let mut buffer = [0; 4096];
    let mut result = Vec::new();
    let mut total = 0;
    while let Ok(count) = input.read(&mut buffer) {
        if count == 0 {
            break;
        }
        total += count;
        let visible = &buffer[..RETAINED.saturating_sub(result.len()).min(count)];
        result.extend_from_slice(visible);
        emit(output, stream, visible);
        if total > OUTPUT_LIMIT {
            exceeded.store(true, Ordering::Relaxed);
            break;
        }
    }
    let mut result = String::from_utf8_lossy(&result).into_owned();
    if total > RETAINED {
        result.push_str("\n[output truncated]");
    }
    result
}

pub(super) struct Invocation {
    pub(super) program: PathBuf,
    pub(super) args: Vec<String>,
    pub(super) writable: bool,
    pub(super) manifest: Option<&'static str>,
}

// Only this fixed bootstrap script is interpreted by a shell. The directory,
// executable and model arguments arrive as positional arguments.
const WRITABLE_SNAPSHOT: &str = r#"
    set -eu
    mkdir /tmp/project
    cp -a /source/. /tmp/project/
    cd "/tmp/project/$1"
    shift
    exec "$@"
"#;

pub(super) fn run(
    invocation: Invocation,
    path: &Path,
    directory: &str,
    cancel: &AtomicBool,
    output: Option<Channel<CommandOutput>>,
) -> Result<String, String> {
    if cancel.load(Ordering::Relaxed) {
        return Err("Project command cancelled.".into());
    }
    let mut isolated = sandbox();
    isolated.arg("--ro-bind").arg(path);
    if invocation.writable {
        isolated
            .args([
                "/source",
                "--",
                "/bin/sh",
                "-c",
                WRITABLE_SNAPSHOT,
                "redchats-command",
            ])
            .arg(directory);
    } else {
        isolated
            .args(["/project", "--chdir"])
            .arg(format!("/project/{directory}"))
            .arg("--");
    }
    let mut child = isolated
        .arg(&invocation.program)
        .args(&invocation.args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start the isolated project command: {error}"))?;
    let exceeded = AtomicBool::new(false);
    let stdout = child.stdout.take().expect("piped stdout");
    let stderr = child.stderr.take().expect("piped stderr");
    let (status, stdout, stderr) = thread::scope(|scope| {
        let stdout = scope.spawn(|| capture(stdout, &exceeded, &output, Stream::Stdout));
        let errors = scope.spawn(|| capture(stderr, &exceeded, &output, Stream::Stderr));
        let status = wait(&mut child, cancel, &exceeded, TIMEOUT);
        (
            status,
            stdout.join().unwrap_or_default(),
            errors.join().unwrap_or_default(),
        )
    });
    let command = format!("{} {:?}", invocation.program.display(), invocation.args);
    let result = match status {
        Ok(status) if !exceeded.load(Ordering::Relaxed) => {
            let output = format!("{command}\n{status}\n{stdout}\n{stderr}");
            return if status.success() {
                Ok(output)
            } else {
                Err(output)
            };
        }
        Ok(_) => "Project command exceeded the output limit.".into(),
        Err(error) => error,
    };
    Err(format!("{command}\n{result}\n{stdout}\n{stderr}"))
}
