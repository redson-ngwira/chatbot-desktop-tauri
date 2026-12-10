//! Wire protocol for the exec server: one JSON object per line.
//!
//! Requests are [`RequestLine`]s — a flat envelope
//! `{"id": "...", "method": "ping"}` or
//! `{"id": "...", "method": "exec", "words": [...], "cwd": "..."}`.
//! [`ExecRequest`] is the typed form of an exec request once the
//! method dispatch has confirmed `words`/`cwd` are present.
//!
//! Responses are [`ResponseLine`]s:
//! `{"id": "...", "ok": true, ...}` on success (exec successes add
//! `stdout`/`stderr`/`code`) and
//! `{"id": "...", "ok": false, "error": "..."}` on failure.
//! [`ExecResponse`] is the typed mirror of an exec outcome, with
//! the captured output in the serde-friendly [`ExecReportWire`]
//! (the runner's own `ExecReport` deliberately carries no serde).

use redchats_exec::ExecReport;
use serde::Deserialize;
use serde::Serialize;

/// Method name for a liveness check.
pub const METHOD_PING: &str = "ping";
/// Method name for running a command.
pub const METHOD_EXEC: &str = "exec";

/// A typed exec request: run `words` in `cwd`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecRequest {
    /// Caller-chosen correlation id, echoed in the response.
    pub id: String,
    /// Program word plus arguments (no shell).
    pub words: Vec<String>,
    /// Working directory for the command.
    pub cwd: String,
}

/// Serde mirror of `redchats_exec::ExecReport`'s captured output.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecReportWire {
    /// Captured stdout (lossy UTF-8).
    pub stdout: String,
    /// Captured stderr (lossy UTF-8).
    pub stderr: String,
    /// Exit code, or `None` when terminated by a signal.
    pub code: Option<i32>,
}

impl From<ExecReport> for ExecReportWire {
    fn from(report: ExecReport) -> Self {
        Self {
            stdout: report.stdout,
            stderr: report.stderr,
            code: report.code,
        }
    }
}

impl From<&ExecReport> for ExecReportWire {
    fn from(report: &ExecReport) -> Self {
        Self {
            stdout: report.stdout.clone(),
            stderr: report.stderr.clone(),
            code: report.code,
        }
    }
}

/// Typed outcome of one exec request.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExecResponse {
    /// Correlation id copied from the request.
    pub id: String,
    /// Captured output on success, error message on failure.
    pub result: Result<ExecReportWire, String>,
}

impl ExecResponse {
    /// Successful response carrying captured output.
    pub fn ok(id: impl Into<String>, report: ExecReportWire) -> Self {
        Self {
            id: id.into(),
            result: Ok(report),
        }
    }

    /// Successful response built directly from a runner report.
    pub fn from_report(id: impl Into<String>, report: &ExecReport) -> Self {
        Self::ok(id, ExecReportWire::from(report))
    }

    /// Failed response carrying an error message.
    pub fn err(id: impl Into<String>, error: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            result: Err(error.into()),
        }
    }
}

/// One request line: the flat `{id, method, words?, cwd?}` envelope.
///
/// Missing `id`/`method` default to empty strings (so a malformed
/// line still produces a shaped error response rather than an
/// unparseable one) and `words`/`cwd` are simply absent on pings.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RequestLine {
    /// Caller-chosen correlation id, echoed in the response.
    #[serde(default)]
    pub id: String,
    /// `"ping"` or `"exec"`; anything else is an error response.
    #[serde(default)]
    pub method: String,
    /// Program word plus arguments; required for `exec`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub words: Option<Vec<String>>,
    /// Working directory; required for `exec` (the server defaults
    /// a missing cwd to `"."`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
}

impl RequestLine {
    /// Parse one NDJSON request line.
    pub fn parse(line: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(line)
    }

    /// Build a `ping` request.
    pub fn ping(id: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            method: METHOD_PING.to_owned(),
            words: None,
            cwd: None,
        }
    }

    /// Build an `exec` request.
    pub fn exec(id: impl Into<String>, words: Vec<String>, cwd: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            method: METHOD_EXEC.to_owned(),
            words: Some(words),
            cwd: Some(cwd.into()),
        }
    }

    /// The typed exec request this line represents, when it carries
    /// words. A missing cwd defaults to `"."` (the server process's
    /// current directory).
    pub fn to_exec_request(&self) -> Option<ExecRequest> {
        let words = self.words.clone()?;
        Some(ExecRequest {
            id: self.id.clone(),
            words,
            cwd: self.cwd.clone().unwrap_or_else(|| ".".to_owned()),
        })
    }
}

/// One response line written by the server.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResponseLine {
    /// Correlation id copied from the request (empty when the
    /// request line itself could not be parsed).
    pub id: String,
    /// Whether the request succeeded.
    pub ok: bool,
    /// Captured stdout; present on exec success.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stdout: Option<String>,
    /// Captured stderr; present on exec success.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stderr: Option<String>,
    /// Exit code on exec success (`null` when the process was
    /// terminated by a signal, and on non-exec responses). Always
    /// emitted so exec responses never drop the field.
    #[serde(default)]
    pub code: Option<i32>,
    /// Error message; present on failure.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// `pong` response to a `ping` request.
pub fn pong_response(id: &str) -> ResponseLine {
    ResponseLine {
        id: id.to_owned(),
        ok: true,
        stdout: None,
        stderr: None,
        code: None,
        error: None,
    }
}

/// Successful exec response carrying the captured output.
pub fn exec_response(id: &str, report: ExecReportWire) -> ResponseLine {
    ResponseLine {
        id: id.to_owned(),
        ok: true,
        stdout: Some(report.stdout),
        stderr: Some(report.stderr),
        code: report.code,
        error: None,
    }
}

/// Shaped error response for one request id.
pub fn error_response(id: &str, error: impl Into<String>) -> ResponseLine {
    ResponseLine {
        id: id.to_owned(),
        ok: false,
        stdout: None,
        stderr: None,
        code: None,
        error: Some(error.into()),
    }
}

/// Error response for a request line that failed to parse; there
/// is no id to echo, so it is empty.
pub fn parse_error_response(error: impl Into<String>) -> ResponseLine {
    error_response("", error)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_line_parses_flat_envelope() {
        let ping = RequestLine::parse(r#"{"id":"1","method":"ping"}"#).expect("parse ping");
        assert_eq!(ping, RequestLine::ping("1"));

        let exec =
            RequestLine::parse(r#"{"id":"2","method":"exec","words":["echo","hi"],"cwd":"/tmp"}"#)
                .expect("parse exec");
        assert_eq!(
            exec.to_exec_request(),
            Some(ExecRequest {
                id: "2".to_owned(),
                words: vec!["echo".to_owned(), "hi".to_owned()],
                cwd: "/tmp".to_owned(),
            })
        );
    }

    #[test]
    fn request_line_rejects_non_json() {
        assert!(RequestLine::parse("{not json").is_err());
    }

    #[test]
    fn report_wire_converts_from_runner_report() {
        let report = ExecReport {
            events: vec![redchats_exec::ExecEvent::Completed {
                code: Some(3),
                success: false,
            }],
            stdout: "out".to_owned(),
            stderr: "err".to_owned(),
            code: Some(3),
        };
        let wire = ExecReportWire::from(&report);
        assert_eq!(
            wire,
            ExecReportWire {
                stdout: "out".to_owned(),
                stderr: "err".to_owned(),
                code: Some(3),
            }
        );

        let response = ExecResponse::from_report("9", &report);
        assert_eq!(response.result, Ok(wire));
    }

    #[test]
    fn response_builders_shape_the_wire() {
        let pong = serde_json::to_value(pong_response("1")).expect("serialize pong");
        assert_eq!(pong["id"], "1");
        assert_eq!(pong["ok"], true);

        let exec = serde_json::to_value(exec_response(
            "2",
            ExecReportWire {
                stdout: "hi\n".to_owned(),
                stderr: String::new(),
                code: Some(0),
            },
        ))
        .expect("serialize exec response");
        assert_eq!(exec["ok"], true);
        assert_eq!(exec["stdout"], "hi\n");
        assert_eq!(exec["code"], 0);

        let failed = serde_json::to_value(error_response("3", "boom")).expect("serialize error");
        assert_eq!(failed["ok"], false);
        assert_eq!(failed["error"], "boom");
    }

    #[test]
    fn exec_event_uses_kebab_kind_tag() {
        // The runner's event enum lives in redchats-exec (which has
        // no serde_json dep); pin its wire tag here instead.
        let event = redchats_exec::ExecEvent::Started {
            words: vec!["echo".to_owned()],
            cwd: "/tmp".to_owned(),
        };
        let json = serde_json::to_string(&event).expect("serialize event");
        assert!(json.contains(r#""kind":"started""#), "{json}");
    }
}
