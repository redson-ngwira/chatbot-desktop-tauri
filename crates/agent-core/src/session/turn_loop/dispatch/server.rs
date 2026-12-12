//! Translation of server-owned tool calls (`POST /api/agent/turn`)
//! to the host catalogue, applied in [`super::dispatch_tool`]
//! before registry validation and handler dispatch.
//!
//! The backend owns the definitions for signed-in gateway turns
//! (`../backend/internal/inference/desktop.go`): `list_files{path}`,
//! `read_file{path,startLine?,lineCount?}`, `search_files{query,
//! path?}`, `write_file{path,content}`, `edit_file{path,oldText,
//! newText}`, `run_command{program,args[]}`, plus conditional
//! `create_directory{path}`, `run_project_check{check,directory,
//! includeProposals}` and `run_project_command{program,args[],
//! directory,includeProposals}`. Our stored transcript always
//! keeps the original server name/arguments verbatim (the gateway
//! echoes them back), so this translation is dispatch-local only:
//!
//! - `run_command` → host `shell` with a quoted command string
//!   (still guardian- then policy-gated like any shell call).
//! - `run_project_command` (server program/args spelling) → host
//!   `shell` likewise. Limitations: `directory` (server runs in
//!   that subdirectory of a disposable copy) and `includeProposals`
//!   (server snapshot staging) are **not** honoured — the command
//!   runs in the live project root through the host shell gates.
//!   The host `{command}` spelling passes through unchanged.
//! - `edit_file{oldText,newText}` → host `edit_file{find,replace}`.
//! - `read_file{startLine,lineCount}` → the server field names are
//!   stripped and their values mapped to host `start`/`end`
//!   (1-based inclusive, clamped by the handler). The host returns
//!   a bounded page and gives a continuation line when needed.
//! - `search_files{query,path?}` keeps the directory scope.
//! - `create_directory{path}` passes through to the workspace handler.
//! - `run_project_check` — the server's isolated-snapshot check
//!   has no host equivalent (the gateway is called with no local
//!   check profile, so the server does not offer it), so it
//!   refuses honestly.
//! - Unknown names pass through unchanged: the registry then
//!   reports `unknown tool: <name>` as an honest error tool row.

use serde_json::{Map, Value, json};

use super::string_field;

/// Outcome of translating one server call for host dispatch.
pub(super) enum Translation {
    /// Host tool name + rewritten arguments.
    Host(String, Value),
    /// Honest refusal detail for the error tool row.
    Error(String),
}

pub(super) fn translate_server_call(name: &str, args: &Value) -> Translation {
    match name {
        "run_command" => match program_args_command(args) {
            Some(command) => Translation::Host(
                "shell".to_owned(),
                with_background(json!({ "command": command }), args),
            ),
            None => Translation::Error(
                "run_command requires a non-empty string \"program\" and a string-array \
                 \"args\""
                    .to_owned(),
            ),
        },
        "run_project_command" if args.get("program").is_some() => {
            match program_args_command(args) {
                Some(command) => Translation::Host(
                    "shell".to_owned(),
                    with_background(json!({ "command": command }), args),
                ),
                None => Translation::Error(
                    "run_project_command requires a non-empty string \"program\" and a \
                     string-array \"args\""
                        .to_owned(),
                ),
            }
        }
        "run_project_check" => Translation::Error(
            "tool requires host: run_project_check (server snapshot check has no host handler)"
                .to_owned(),
        ),
        "edit_file" if args.get("oldText").is_some() || args.get("newText").is_some() => {
            match (
                string_field(args, "path"),
                string_field(args, "oldText"),
                string_field(args, "newText"),
            ) {
                (Some(path), Some(old_text), Some(new_text)) => Translation::Host(
                    "edit_file".to_owned(),
                    json!({ "path": path, "find": old_text, "replace": new_text }),
                ),
                _ => Translation::Error(
                    "edit_file requires string \"path\", \"oldText\", and \"newText\"".to_owned(),
                ),
            }
        }
        "read_file" => Translation::Host("read_file".to_owned(), read_file_args(args)),
        "search_files" => Translation::Host("search_files".to_owned(), search_files_args(args)),
        other => Translation::Host(other.to_owned(), args.clone()),
    }
}

/// Carry an explicit `"background": true` from server args into the
/// host shell args (absent/false adds nothing — stored transcript
/// args stay verbatim either way; this is dispatch-local).
fn with_background(mut host_args: Value, server_args: &Value) -> Value {
    if server_args.get("background").and_then(Value::as_bool) == Some(true) {
        host_args["background"] = json!(true);
    }
    host_args
}

/// `{program, args[]}` → one quoted shell command string. `None`
/// when `program` is missing/blank or `args` is present but not a
/// string array (never approximated). Absent `args` reads as `[]`.
fn program_args_command(args: &Value) -> Option<String> {
    let program = string_field(args, "program").filter(|p| !p.trim().is_empty())?;
    let mut words = vec![program];
    match args.get("args") {
        None | Some(Value::Null) => {}
        Some(Value::Array(items)) => {
            for item in items {
                words.push(item.as_str()?.to_owned());
            }
        }
        Some(_) => return None,
    }
    Some(
        words
            .iter()
            .map(|w| shell_quote(w))
            .collect::<Vec<_>>()
            .join(" "),
    )
}

/// POSIX-safe quoting for one shell word: bare when it is already
/// plain (`[A-Za-z0-9_@%+=:,./-]`), else single-quoted with the
/// `'\''` escape for embedded quotes.
fn shell_quote(word: &str) -> String {
    let bare = !word.is_empty()
        && word.bytes().all(|b| {
            b.is_ascii_alphanumeric()
                || matches!(
                    b,
                    b'_' | b'@' | b'%' | b'+' | b'=' | b':' | b',' | b'.' | b'/' | b'-'
                )
        });
    if bare {
        word.to_owned()
    } else {
        format!("'{}'", word.replace('\'', "'\\''"))
    }
}

/// Host `read_file` args: `path` plus `start`/`end`. Server-only
/// `startLine`/`lineCount` never survive (values map onto
/// `start`/`end` when usable integers; anything else is ignored).
fn read_file_args(args: &Value) -> Value {
    let mut out = Map::new();
    if let Some(path) = string_field(args, "path") {
        out.insert("path".to_owned(), Value::String(path));
    }
    let start = u64_field(args, "start").or_else(|| u64_field(args, "startLine"));
    let end = u64_field(args, "end").or_else(|| {
        u64_field(args, "lineCount")
            .filter(|count| *count > 0)
            .map(|count| start.unwrap_or(1).max(1).saturating_add(count - 1))
    });
    if let Some(start) = start {
        out.insert("start".to_owned(), json!(start));
    }
    if let Some(end) = end {
        out.insert("end".to_owned(), json!(end));
    }
    Value::Object(out)
}

/// Keep the directory scope in the translated search arguments.
fn search_files_args(args: &Value) -> Value {
    let mut out = Map::new();
    for field in ["query", "path", "include", "mode"] {
        if let Some(value) = args.get(field) {
            out.insert(field.to_owned(), value.clone());
        }
    }
    Value::Object(out)
}

fn u64_field(args: &Value, field: &str) -> Option<u64> {
    args.get(field).and_then(Value::as_u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host(name: &str, args: &Value) -> (String, Value) {
        match translate_server_call(name, args) {
            Translation::Host(n, a) => (n, a),
            Translation::Error(detail) => panic!("expected host translation, got error: {detail}"),
        }
    }

    #[test]
    fn run_command_quotes_program_and_args_into_shell() {
        let args: Value =
            serde_json::from_str(r#"{"program":"echo","args":["hi there","safe"]}"#).unwrap();
        let (name, host_args) = host("run_command", &args);
        assert_eq!(name, "shell");
        assert_eq!(host_args["command"], "echo 'hi there' safe");
        // Missing/blank program or non-string args refuse honestly.
        for bad in [
            r#"{"args":[]}"#,
            r#"{"program":"  ","args":[]}"#,
            r#"{"program":"echo","args":"oops"}"#,
            r#"{"program":"echo","args":[1]}"#,
        ] {
            let args: Value = serde_json::from_str(bad).unwrap();
            match translate_server_call("run_command", &args) {
                Translation::Error(detail) => {
                    assert!(detail.contains("run_command"), "{bad}: {detail}")
                }
                Translation::Host(n, a) => panic!("{bad} must refuse, got {n} {a}"),
            }
        }
        let args: Value =
            serde_json::from_str(r#"{"program":"cargo","args":["test","--quiet"]}"#).unwrap();
        let (_, host_args) = host("run_command", &args);
        assert_eq!(host_args["command"], "cargo test --quiet");
        // background=true carries through to the host shell args.
        let args: Value =
            serde_json::from_str(r#"{"program":"sleep","args":["30"],"background":true}"#).unwrap();
        let (_, host_args) = host("run_command", &args);
        assert_eq!(host_args["background"], json!(true));
    }

    #[test]
    fn shell_quote_bare_single_and_escape_cases() {
        assert_eq!(shell_quote("cargo"), "cargo");
        assert_eq!(shell_quote("./run.sh"), "./run.sh");
        assert_eq!(shell_quote("a=b,c:d"), "a=b,c:d");
        assert_eq!(shell_quote("hi there"), "'hi there'");
        assert_eq!(shell_quote(""), "''");
        assert_eq!(shell_quote("it's"), "'it'\\''s'");
        assert_eq!(shell_quote("$HOME`x`"), "'$HOME`x`'");
    }

    #[test]
    fn edit_file_server_spelling_maps_to_find_replace() {
        let args: Value =
            serde_json::from_str(r#"{"path":"a.rs","oldText":"old","newText":"new"}"#).unwrap();
        let (name, host_args) = host("edit_file", &args);
        assert_eq!(name, "edit_file");
        assert_eq!(
            host_args,
            json!({"path":"a.rs","find":"old","replace":"new"})
        );
        // Host spelling passes through untouched.
        let host_spelled: Value =
            serde_json::from_str(r#"{"path":"a.rs","find":"x","replace":"y"}"#).unwrap();
        let (name, host_args) = host("edit_file", &host_spelled);
        assert_eq!(name, "edit_file");
        assert_eq!(host_args, host_spelled);
        // Partial server spelling refuses.
        let partial: Value = serde_json::from_str(r#"{"path":"a.rs","oldText":"old"}"#).unwrap();
        match translate_server_call("edit_file", &partial) {
            Translation::Error(detail) => assert!(detail.contains("oldText"), "{detail}"),
            Translation::Host(n, a) => panic!("partial server edit must refuse, got {n} {a}"),
        }
    }

    #[test]
    fn read_file_strips_server_fields_and_maps_window() {
        let args: Value =
            serde_json::from_str(r#"{"path":"a.rs","startLine":3,"lineCount":2}"#).unwrap();
        let (name, host_args) = host("read_file", &args);
        assert_eq!(name, "read_file");
        assert_eq!(host_args, json!({"path":"a.rs","start":3,"end":4}));
        assert!(host_args.get("startLine").is_none() && host_args.get("lineCount").is_none());
        // Unusable window values are ignored, never passed through.
        let args: Value =
            serde_json::from_str(r#"{"path":"a.rs","startLine":"soon","lineCount":-1}"#).unwrap();
        let (_, host_args) = host("read_file", &args);
        assert_eq!(host_args, json!({"path":"a.rs"}));
    }

    #[test]
    fn search_files_keeps_path_scope() {
        let args: Value = serde_json::from_str(r#"{"query":"needle","path":"src/"}"#).unwrap();
        let (name, host_args) = host("search_files", &args);
        assert_eq!(name, "search_files");
        assert_eq!(host_args, json!({"query":"needle","path":"src/"}));
    }

    #[test]
    fn unsupported_snapshot_check_refuses_honestly() {
        for name in ["run_project_check"] {
            match translate_server_call(name, &json!({"path":"x"})) {
                Translation::Error(detail) => {
                    assert!(detail.contains("tool requires host"), "{name}: {detail}");
                    assert!(detail.contains(name), "{name}: {detail}");
                }
                Translation::Host(n, a) => panic!("{name} must refuse, got {n} {a}"),
            }
        }
    }

    #[test]
    fn run_project_command_server_spelling_becomes_quoted_shell() {
        let args: Value = serde_json::from_str(
            r#"{"program":"go","args":["test","./..."],"directory":"sub","includeProposals":true}"#,
        )
        .unwrap();
        let (name, host_args) = host("run_project_command", &args);
        assert_eq!(name, "shell");
        assert_eq!(host_args["command"], "go test ./...");
        // Host {command} spelling passes through to the alias layer.
        let host_spelled: Value = serde_json::from_str(r#"{"command":"ls"}"#).unwrap();
        let (name, host_args) = host("run_project_command", &host_spelled);
        assert_eq!(name, "run_project_command");
        assert_eq!(host_args, host_spelled);
    }

    #[test]
    fn unknown_names_pass_through_for_registry_rejection() {
        let args = json!({"anything": 1});
        let (name, host_args) = host("frobnicate", &args);
        assert_eq!(name, "frobnicate");
        assert_eq!(host_args, args);
    }
}
