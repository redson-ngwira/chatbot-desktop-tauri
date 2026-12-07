//! LSP session lifecycle (RP-U25): initialize handshake, transient
//! documents, closed ops, poison-on-cancel teardown, and result
//! normalisation into bridge DTOs.

use super::LspOp;
use super::transport::LspTransport;
use crate::code::protocol::{LspLocationDto, LspNavigationResultDto};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

// --- Session lifecycle ---

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SessionState {
    Ready,
    Poisoned,
    Closed,
}

/// One language-server session for a workspace: initialize handshake,
/// transient documents (didOpen/didChange/didClose, full sync),
/// closed ops, poison-on-cancel teardown.
pub struct LspSession {
    transport: Box<dyn LspTransport>,
    state: SessionState,
    open_docs: BTreeMap<String, i32>,
    diagnostics: BTreeMap<String, Value>,
}

impl LspSession {
    pub fn start(mut transport: Box<dyn LspTransport>, workspace: &Path) -> Result<Self, String> {
        let root_uri = path_to_uri(workspace);
        let result = transport.request(
            "initialize",
            json!({
                "processId": Value::Null,
                "rootUri": root_uri,
                "workspaceFolders": [{"uri": root_uri, "name": workspace_name(workspace)}],
                "capabilities": {},
            }),
        )?;
        let _ = result; // capabilities recorded by the server; ops stay closed
        let mut session = Self {
            transport,
            state: SessionState::Ready,
            open_docs: BTreeMap::new(),
            diagnostics: BTreeMap::new(),
        };
        session.notify_ready("initialized", json!({}))?;
        Ok(session)
    }

    fn poison(&mut self, reason: String) -> String {
        self.state = SessionState::Poisoned;
        self.transport.teardown();
        reason
    }

    fn require_ready(&self) -> Result<(), String> {
        match self.state {
            SessionState::Ready => Ok(()),
            SessionState::Poisoned => Err(
                "lsp session poisoned by an earlier failure/cancel; restart required".to_owned(),
            ),
            SessionState::Closed => Err("lsp session closed".to_owned()),
        }
    }

    fn collect_diagnostics(&mut self) {
        for note in self.transport.drain_notifications() {
            if note.get("method").and_then(Value::as_str) == Some("textDocument/publishDiagnostics")
                && let Some(params) = note.get("params")
                && let Some(uri) = params.get("uri").and_then(Value::as_str)
            {
                self.diagnostics.insert(uri.to_owned(), params.clone());
            }
        }
    }

    fn send_request(
        &mut self,
        method: &str,
        params: Value,
        cancel: &AtomicBool,
    ) -> Result<Value, String> {
        self.require_ready()?;
        if cancel.load(Ordering::Relaxed) {
            return Err(self.poison(format!(
                "lsp {method} cancelled by caller; session poisoned and torn down"
            )));
        }
        match self.transport.request(method, params) {
            Ok(value) => {
                self.collect_diagnostics();
                if cancel.load(Ordering::Relaxed) {
                    return Err(self.poison(format!(
                        "lsp {method} cancelled during flight; session poisoned and torn down"
                    )));
                }
                Ok(value)
            }
            Err(error) => Err(self.poison(format!("{error}; session poisoned and torn down"))),
        }
    }

    fn notify_ready(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.require_ready()?;
        self.transport.notify(method, params)
    }

    /// Transient document open (full-sync text; server holds no
    /// durable copy — close forgets it).
    pub fn open_document(
        &mut self,
        uri: &str,
        language_id: &str,
        text: &str,
    ) -> Result<(), String> {
        self.notify_ready(
            "textDocument/didOpen",
            json!({"textDocument": {"uri": uri, "languageId": language_id, "version": 1, "text": text}}),
        )?;
        self.open_docs.insert(uri.to_owned(), 1);
        Ok(())
    }

    pub fn change_document(&mut self, uri: &str, text: &str) -> Result<(), String> {
        let version = self.open_docs.get(uri).copied().unwrap_or(0) + 1;
        self.notify_ready(
            "textDocument/didChange",
            json!({"textDocument": {"uri": uri, "version": version}, "contentChanges": [{"text": text}]}),
        )?;
        self.open_docs.insert(uri.to_owned(), version);
        Ok(())
    }

    pub fn close_document(&mut self, uri: &str) -> Result<(), String> {
        self.notify_ready(
            "textDocument/didClose",
            json!({"textDocument": {"uri": uri}}),
        )?;
        self.open_docs.remove(uri);
        Ok(())
    }

    /// True while a transient document is open in this session.
    pub fn is_open(&self, uri: &str) -> bool {
        self.open_docs.contains_key(uri)
    }

    /// Latest publishDiagnostics params for one URI, if any arrived.
    pub fn diagnostics_for(&self, uri: &str) -> Option<&Value> {
        self.diagnostics.get(uri)
    }

    pub fn is_poisoned(&self) -> bool {
        self.state == SessionState::Poisoned
    }

    /// Graceful teardown: shutdown + exit, then kill. Idempotent.
    pub fn teardown(&mut self) {
        if self.state == SessionState::Ready {
            let _ = self.transport.request("shutdown", Value::Null);
            let _ = self.transport.notify("exit", Value::Null);
        }
        self.transport.teardown();
        self.state = SessionState::Closed;
    }

    fn ok_dto(
        &self,
        op: LspOp,
        locations: Vec<LspLocationDto>,
        text: Option<String>,
    ) -> LspNavigationResultDto {
        LspNavigationResultDto {
            state: "ok".to_owned(),
            op: op.wire_name().to_owned(),
            locations,
            text,
            reason: None,
        }
    }

    /// Position ops: definition / references / implementation / hover.
    pub fn position_op(
        &mut self,
        op: LspOp,
        uri: &str,
        line: u32,
        character: u32,
        cancel: &AtomicBool,
    ) -> Result<LspNavigationResultDto, String> {
        let mut params = json!({
            "textDocument": {"uri": uri},
            "position": {"line": line, "character": character},
        });
        if op == LspOp::References {
            params["context"] = json!({"includeDeclaration": true});
        }
        let value = self.send_request(op.method(), params, cancel)?;
        let (locations, text) = if op == LspOp::Hover {
            (Vec::new(), hover_text(&value))
        } else {
            (locations_from_value(&value), None)
        };
        Ok(self.ok_dto(op, locations, text))
    }

    pub fn workspace_symbol(
        &mut self,
        query: &str,
        cancel: &AtomicBool,
    ) -> Result<LspNavigationResultDto, String> {
        let value = self.send_request("workspace/symbol", json!({"query": query}), cancel)?;
        Ok(self.ok_dto(LspOp::WorkspaceSymbol, locations_from_value(&value), None))
    }

    pub fn document_symbol(
        &mut self,
        uri: &str,
        cancel: &AtomicBool,
    ) -> Result<LspNavigationResultDto, String> {
        let value = self.send_request(
            "textDocument/documentSymbol",
            json!({"textDocument": {"uri": uri}}),
            cancel,
        )?;
        let path = uri_to_path(uri);
        let locations = document_symbols_from_value(&value, &path);
        Ok(self.ok_dto(LspOp::DocumentSymbol, locations, None))
    }
}

impl Drop for LspSession {
    fn drop(&mut self) {
        self.teardown();
    }
}

// --- Result normalisation ---

fn start_of(range: &Value) -> Option<(usize, usize)> {
    let start = range.get("start")?;
    Some((
        start.get("line")?.as_u64()? as usize + 1,
        start.get("character")?.as_u64()? as usize + 1,
    ))
}

fn location_like(value: &Value) -> Option<LspLocationDto> {
    // Location {uri, range} | LocationLink {targetUri, target*} |
    // SymbolInformation {location: Location}.
    let direct = value.get("location").filter(|loc| loc.get("uri").is_some());
    let item = direct.unwrap_or(value);
    let uri = item
        .get("uri")
        .or_else(|| item.get("targetUri"))?
        .as_str()?;
    let range = item
        .get("range")
        .or_else(|| item.get("targetSelectionRange"))
        .or_else(|| item.get("targetRange"))?;
    let (line, column) = start_of(range)?;
    Some(LspLocationDto {
        path: uri_to_path(uri),
        line,
        column,
    })
}

pub fn locations_from_value(value: &Value) -> Vec<LspLocationDto> {
    match value {
        Value::Array(items) => items.iter().filter_map(location_like).collect(),
        Value::Object(_) => location_like(value).into_iter().collect(),
        _ => Vec::new(),
    }
}

pub fn document_symbols_from_value(value: &Value, path: &str) -> Vec<LspLocationDto> {
    fn walk(symbol: &Value, path: &str, out: &mut Vec<LspLocationDto>) {
        // DocumentSymbol {range, selectionRange?, children?} or a
        // flat SymbolInformation {location}.
        if let Some(loc) = location_like(symbol) {
            out.push(loc);
        } else if let Some(range) = symbol.get("selectionRange").or_else(|| symbol.get("range"))
            && let Some((line, column)) = start_of(range)
        {
            out.push(LspLocationDto {
                path: path.to_owned(),
                line,
                column,
            });
        }
        if let Some(children) = symbol.get("children").and_then(Value::as_array) {
            for child in children {
                walk(child, path, out);
            }
        }
    }
    let mut out = Vec::new();
    match value {
        Value::Array(items) => {
            for item in items {
                walk(item, path, &mut out);
            }
        }
        Value::Object(_) => walk(value, path, &mut out),
        _ => {}
    }
    out
}

fn hover_text(value: &Value) -> Option<String> {
    let contents = value.get("contents")?;
    match contents {
        Value::String(text) => Some(text.clone()),
        Value::Array(parts) => {
            let texts: Vec<String> = parts
                .iter()
                .filter_map(|part| {
                    part.get("value")
                        .and_then(Value::as_str)
                        .or_else(|| part.as_str())
                        .map(ToOwned::to_owned)
                })
                .collect();
            (!texts.is_empty()).then(|| texts.join("\n"))
        }
        Value::Object(_) => contents
            .get("value")
            .and_then(Value::as_str)
            .map(ToOwned::to_owned),
        _ => None,
    }
}

// --- URI helpers (file:// minimal percent handling) ---

pub fn path_to_uri(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    let mut encoded = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            ' ' => encoded.push_str("%20"),
            '#' => encoded.push_str("%23"),
            '?' => encoded.push_str("%3F"),
            '%' => encoded.push_str("%25"),
            other => encoded.push(other),
        }
    }
    if encoded.starts_with('/') {
        format!("file://{encoded}")
    } else {
        format!("file:///{encoded}")
    }
}

pub fn uri_to_path(uri: &str) -> String {
    let rest = uri.strip_prefix("file://").unwrap_or(uri);
    let mut out = String::with_capacity(rest.len());
    let bytes: Vec<char> = rest.chars().collect();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == '%' && i + 2 < bytes.len() {
            let hex: String = bytes[i + 1..=i + 2].iter().collect();
            if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                out.push(byte as char);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    out
}

fn workspace_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string_lossy().into_owned())
}
