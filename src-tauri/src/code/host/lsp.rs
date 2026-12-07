//! LSP host (RP-U25, SE-13): language-server lifecycle over stdio
//! with Content-Length framing (the MCP line transport's sibling —
//! same scripted-fake trait pattern, LSP framing). IPC-only: no new
//! command string; results ride existing search/read responses as
//! the additive `capabilities.lsp` advertisement plus this module's
//! DTOs (bridge B-U5 leg B injects the composition seam).
//!
//! Closed ops ONLY (SE-13): definition / references / implementation
//! / hover / workspaceSymbol / documentSymbol. Diagnostics stay
//! with checks (publishDiagnostics notifications are captured
//! per-URI for evidence, never an op). Servers route by
//! (workspace, extension) from recorded config; absent/cold/failing
//! servers yield the named `unavailable-by-platform` DTO — never an
//! empty result masquerading as "not found". Cancel poisons the
//! session and tears the server down (its state is untrusted after
//! a cancelled request); the next op respawns fresh.
//!
//! No `lsp-types`/`lsp-server` dependency: RP-K5 names no occasion
//! for them in F22, so params/results are built as `serde_json`
//! values (MCP transport precedent), Context7-consulted shapes.
//!
//! Layout: `transport` (framing + stdio), `session` (lifecycle +
//! ops + normalisation), this file (closed-op enum, extension-
//! routed host registry, global advertisement seam).

pub mod session;
pub mod transport;

#[cfg(test)]
mod tests;

pub use session::{
    LspSession, document_symbols_from_value, locations_from_value, path_to_uri, uri_to_path,
};
pub use transport::{
    LSP_REQUEST_TIMEOUT, LspTransport, StdioLspTransport, encode_frame, read_frame,
};

use crate::code::protocol::LspNavigationResultDto;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, RwLock};

/// Named absence reason (SE-13/B9): server absent ≠ not found.
pub const LSP_ABSENT_REASON: &str = "LSP navigation unavailable — no language server is configured for this workspace \
     (unavailable-by-absence, not \"not found\").";

/// Closed navigation operations (SE-13).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LspOp {
    Definition,
    References,
    Implementation,
    Hover,
    WorkspaceSymbol,
    DocumentSymbol,
}

impl LspOp {
    /// Wire spelling in DTOs (bridge `LspOp` mirror).
    pub fn wire_name(self) -> &'static str {
        match self {
            LspOp::Definition => "definition",
            LspOp::References => "references",
            LspOp::Implementation => "implementation",
            LspOp::Hover => "hover",
            LspOp::WorkspaceSymbol => "workspaceSymbol",
            LspOp::DocumentSymbol => "documentSymbol",
        }
    }

    /// LSP request method.
    pub fn method(self) -> &'static str {
        match self {
            LspOp::Definition => "textDocument/definition",
            LspOp::References => "textDocument/references",
            LspOp::Implementation => "textDocument/implementation",
            LspOp::Hover => "textDocument/hover",
            LspOp::WorkspaceSymbol => "workspace/symbol",
            LspOp::DocumentSymbol => "textDocument/documentSymbol",
        }
    }
}

// --- Host registry (extension-routed, per-key serialisation) ---

/// Recorded server configuration (spawned from this, never from
/// model-supplied argv).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LspServerConfig {
    pub command: String,
    pub args: Vec<String>,
    pub extensions: Vec<String>,
}

enum Route {
    Config(LspServerConfig),
    /// Mutex<Option<..>>: Sync for the host lock + one-shot take.
    Pending(Mutex<Option<Box<dyn LspTransport>>>),
}

#[derive(Default)]
struct HostInner {
    routes: BTreeMap<(PathBuf, String), Route>,
    sessions: BTreeMap<(PathBuf, String), Arc<Mutex<LspSession>>>,
}

/// Extension-routed server registry. One `Mutex<LspSession>` per
/// (workspace, extension) serialises ops for that server (SE-13);
/// different workspaces proceed in parallel.
#[derive(Default)]
pub struct LspHost {
    inner: RwLock<HostInner>,
}

impl LspHost {
    pub fn new() -> Self {
        Self::default()
    }

    /// Route a recorded config for every listed extension.
    pub fn register_config(&self, workspace: &Path, config: LspServerConfig) {
        let mut inner = self.inner.write().unwrap_or_else(|e| e.into_inner());
        for ext in &config.extensions {
            inner.routes.insert(
                (workspace.to_path_buf(), ext.to_lowercase()),
                Route::Config(config.clone()),
            );
        }
    }

    /// Inject a prepared transport (composition seam + test fakes).
    pub fn register_transport(
        &self,
        workspace: &Path,
        extension: &str,
        transport: Box<dyn LspTransport>,
    ) {
        let mut inner = self.inner.write().unwrap_or_else(|e| e.into_inner());
        inner.routes.insert(
            (workspace.to_path_buf(), extension.to_lowercase()),
            Route::Pending(Mutex::new(Some(transport))),
        );
    }

    /// Advertisement fact: true only when ≥1 server is routed.
    pub fn advertised(&self) -> bool {
        self.inner
            .read()
            .map(|inner| !inner.routes.is_empty())
            .unwrap_or(false)
    }

    fn session_for(
        &self,
        workspace: &Path,
        extension: &str,
    ) -> Result<Arc<Mutex<LspSession>>, String> {
        let key = (workspace.to_path_buf(), extension.to_lowercase());
        {
            let inner = self
                .inner
                .read()
                .map_err(|_| "lsp host lock poisoned".to_owned())?;
            if let Some(session) = inner.sessions.get(&key) {
                return Ok(Arc::clone(session));
            }
        }
        let mut inner = self
            .inner
            .write()
            .map_err(|_| "lsp host lock poisoned".to_owned())?;
        if let Some(session) = inner.sessions.get(&key) {
            return Ok(Arc::clone(session));
        }
        let route = inner
            .routes
            .remove(&key)
            .ok_or_else(|| LSP_ABSENT_REASON.to_owned())?;
        let transport: Box<dyn LspTransport> = match route {
            Route::Pending(slot) => slot
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .take()
                .ok_or_else(|| "lsp route transport already claimed".to_owned())?,
            Route::Config(config) => {
                // Reinsert the config so a poisoned session can respawn.
                inner
                    .routes
                    .insert(key.clone(), Route::Config(config.clone()));
                let spawned = StdioLspTransport::spawn(&config.command, &config.args)
                    .map_err(|e| format!("{e}; LSP unavailable for this workspace"))?;
                Box::new(spawned)
            }
        };
        let session = LspSession::start(transport, workspace)?;
        let shared = Arc::new(Mutex::new(session));
        inner.sessions.insert(key, Arc::clone(&shared));
        Ok(shared)
    }

    fn drop_session(&self, workspace: &Path, extension: &str) {
        if let Ok(mut inner) = self.inner.write() {
            inner
                .sessions
                .remove(&(workspace.to_path_buf(), extension.to_lowercase()));
        }
    }

    /// Run one closed op. Absent/cold/failing servers return the
    /// named `unavailable-by-platform` DTO (never an empty "ok");
    /// a failed session is dropped so the next op respawns.
    #[allow(clippy::too_many_arguments)]
    pub fn navigate(
        &self,
        workspace: &Path,
        path: &Path,
        op: LspOp,
        line: u32,
        character: u32,
        query: &str,
        cancel: &AtomicBool,
    ) -> LspNavigationResultDto {
        let unavailable = |reason: String| LspNavigationResultDto {
            state: "unavailable-by-platform".to_owned(),
            op: op.wire_name().to_owned(),
            locations: Vec::new(),
            text: None,
            reason: Some(reason),
        };
        let extension = path
            .extension()
            .map(|ext| ext.to_string_lossy().into_owned())
            .unwrap_or_default();
        let session = match self.session_for(workspace, &extension) {
            Ok(session) => session,
            Err(reason) => return unavailable(reason),
        };
        let uri = path_to_uri(path);
        let result = {
            let mut guard = session.lock().unwrap_or_else(|e| e.into_inner());
            match op {
                LspOp::WorkspaceSymbol => guard.workspace_symbol(query, cancel),
                LspOp::DocumentSymbol => guard.document_symbol(&uri, cancel),
                position => guard.position_op(position, &uri, line, character, cancel),
            }
        };
        match result {
            Ok(dto) => dto,
            Err(reason) => {
                self.drop_session(workspace, &extension);
                unavailable(reason)
            }
        }
    }
}

static GLOBAL_HOST: std::sync::OnceLock<LspHost> = std::sync::OnceLock::new();

/// Process-wide host for the search advertisement seam.
pub fn global_host() -> &'static LspHost {
    GLOBAL_HOST.get_or_init(LspHost::new)
}

/// True when any server is routed in the global host (the
/// `capabilities.lsp` advertisement fact; absent = no claim).
pub fn advertised() -> bool {
    global_host().advertised()
}
