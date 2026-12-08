//! NDJSON serve loop for the exec server.
//!
//! [`serve`] reads one JSON request per line and writes one JSON
//! response line per non-blank request, flushing after each.
//! Blank lines are skipped. A malformed line, an unknown method,
//! or a denied/failed exec each produce a shaped
//! `{"ok": false, "error": ...}` response and the loop continues —
//! one bad line never stops the server. The returned count is the
//! number of non-blank lines handled (each produced a response,
//! including error responses). Execution itself is
//! `redchats_exec::run_noninteractive`, so the supplied
//! [`Policy`] gates every exec exactly as it would in-process.

use std::io;
use std::io::BufRead;
use std::io::Write;
use std::path::Path;

use redchats_exec::run_noninteractive;
use redchats_execpolicy_rules::Policy;

use crate::protocol::METHOD_EXEC;
use crate::protocol::METHOD_PING;
use crate::protocol::RequestLine;
use crate::protocol::ResponseLine;
use crate::protocol::error_response;
use crate::protocol::exec_response;
use crate::protocol::parse_error_response;
use crate::protocol::pong_response;

/// Errors that stop the serve loop. Per-request failures (bad
/// JSON, unknown method, policy denial, spawn failure) are *not*
/// here: they become error response lines and the loop continues.
#[derive(Debug, thiserror::Error)]
pub enum ServeError {
    /// Reading a request or writing/flushing a response failed,
    /// or a response could not be serialized.
    #[error(transparent)]
    Io(#[from] io::Error),
}

/// Serve NDJSON exec requests from `reader` to `writer` until EOF,
/// gating every exec on `policy`. Returns how many non-blank lines
/// were handled (each produced exactly one flushed response line).
pub fn serve<R: BufRead, W: Write>(
    mut reader: R,
    mut writer: W,
    policy: &Policy,
) -> Result<usize, ServeError> {
    let mut handled = 0_usize;
    let mut line = String::new();
    loop {
        line.clear();
        if reader.read_line(&mut line)? == 0 {
            break;
        }
        if line.trim().is_empty() {
            continue;
        }
        let response = handle_line(line.trim(), policy);
        let text = serde_json::to_string(&response)
            .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
        writer.write_all(text.as_bytes())?;
        writer.write_all(b"\n")?;
        writer.flush()?;
        handled += 1;
    }
    Ok(handled)
}

/// Handle one non-blank line: parse errors and dispatch failures
/// become shaped error responses, never loop exits.
fn handle_line(line: &str, policy: &Policy) -> ResponseLine {
    match RequestLine::parse(line) {
        Ok(request) => dispatch(request, policy),
        Err(error) => parse_error_response(error.to_string()),
    }
}

/// Dispatch one parsed request by method (case-insensitive).
fn dispatch(request: RequestLine, policy: &Policy) -> ResponseLine {
    match request.method.to_ascii_lowercase().as_str() {
        METHOD_PING => pong_response(&request.id),
        METHOD_EXEC => dispatch_exec(request, policy),
        other => error_response(
            &request.id,
            format!("unknown method: {other:?} (expected {METHOD_PING:?} or {METHOD_EXEC:?})"),
        ),
    }
}

/// Run one exec request through the policy-gated runner.
fn dispatch_exec(request: RequestLine, policy: &Policy) -> ResponseLine {
    let Some(exec_request) = request.to_exec_request() else {
        return error_response(&request.id, "exec request missing words");
    };
    match run_noninteractive(&exec_request.words, Path::new(&exec_request.cwd), policy) {
        Ok(report) => exec_response(&exec_request.id, report.into()),
        Err(error) => error_response(&exec_request.id, error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::RequestLine as Request;
    use redchats_execpolicy_rules::Decision;
    use std::io::Cursor;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("redchats-exec-server-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create temp root");
        root
    }

    fn words(list: &[&str]) -> Vec<String> {
        list.iter().map(|word| (*word).to_owned()).collect()
    }

    /// Feed `input` through `serve`, returning (handled count, parsed responses).
    fn run(input: &str, policy: &Policy) -> (usize, Vec<serde_json::Value>) {
        let mut out: Vec<u8> = Vec::new();
        let handled =
            serve(Cursor::new(input.as_bytes()), &mut out, policy).expect("serve in-memory input");
        let text = String::from_utf8(out).expect("response bytes are utf8");
        let responses = text
            .lines()
            .map(|line| serde_json::from_str(line).expect("response line is json"))
            .collect();
        (handled, responses)
    }

    fn request_json(request: Request) -> String {
        serde_json::to_string(&request).expect("serialize request")
    }

    #[test]
    fn ping_pongs() {
        let (handled, responses) = run(
            &format!("{}\n", request_json(Request::ping("1"))),
            &Policy::empty(),
        );
        assert_eq!(handled, 1);
        assert_eq!(responses.len(), 1);
        assert_eq!(responses[0]["id"], "1");
        assert_eq!(responses[0]["ok"], true);
    }

    #[test]
    fn exec_echo_returns_captured_output() {
        let root = temp_root("echo");
        let request = Request::exec("2", words(&["echo", "hello"]), root.display().to_string());
        let (handled, responses) = run(&format!("{}\n", request_json(request)), &Policy::empty());
        assert_eq!(handled, 1);
        assert_eq!(responses[0]["id"], "2");
        assert_eq!(responses[0]["ok"], true);
        assert_eq!(responses[0]["stdout"], "hello\n");
        assert_eq!(responses[0]["code"], 0);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn bad_json_line_errors_but_ping_still_works() {
        let input = format!("{{not json\n{}\n", request_json(Request::ping("3")));
        let (handled, responses) = run(&input, &Policy::empty());
        // Both non-blank lines were handled: the bad line got an
        // error response, the ping after it still ponged.
        assert_eq!(handled, 2);
        assert_eq!(responses.len(), 2);
        assert_eq!(responses[0]["ok"], false);
        assert!(
            responses[0]["error"]
                .as_str()
                .is_some_and(|e| !e.is_empty()),
            "{responses:?}"
        );
        assert_eq!(responses[1]["id"], "3");
        assert_eq!(responses[1]["ok"], true);
    }

    #[test]
    fn forbidden_touch_never_executes() {
        let root = temp_root("forbidden-touch");
        let mut policy = Policy::empty();
        policy
            .add_prefix_rule(&words(&["touch"]), Decision::Forbidden)
            .expect("add forbidden touch rule");
        let request = Request::exec(
            "4",
            words(&["touch", "marker.txt"]),
            root.display().to_string(),
        );
        let (handled, responses) = run(&format!("{}\n", request_json(request)), &policy);
        assert_eq!(handled, 1);
        assert_eq!(responses[0]["ok"], false);
        let error = responses[0]["error"].as_str().expect("error message");
        assert!(error.contains("Forbidden"), "{error}");
        assert!(!root.join("marker.txt").exists(), "touch must not have run");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn unknown_method_and_blank_lines() {
        let input = "\n".to_owned()
            + &format!("{}\n", request_json(Request::ping("5")))
            + "\n{\"id\":\"6\",\"method\":\"explode\"}\n";
        let (handled, responses) = run(&input, &Policy::empty());
        assert_eq!(handled, 2, "blank lines are skipped, not handled");
        assert_eq!(responses[0]["ok"], true);
        assert_eq!(responses[1]["id"], "6");
        assert_eq!(responses[1]["ok"], false);
    }
}
