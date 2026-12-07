//! External-editor seam (RP-U23, PLAN F21 additive pin
//! `code_open_external_editor`): write the draft to a fenced temp file
//! beside the journal dir, spawn the user's configured editor on it
//! (argv array, never a shell string), wait for exit, read the edited
//! text back (≤64 KiB editor pin) and return it. Draft safety (empty
//! file = no change) is UI-side; this host returns text only.
//!
//! Editor resolution: `$VISUAL` → `$EDITOR` (each a whitespace-split
//! command line: program token plus literal fixed args — no quotes,
//! globs or shell expansion; an explicit value that cannot resolve
//! under the system prefixes refuses named rather than silently
//! falling through) → `sensible-editor` → `vi`, resolved through the
//! path-pinned `checks::programs` resolver (never the caller's
//! `PATH`, never cwd). The editor binary comes from recorded user
//! configuration only, never model-supplied argv.

use crate::code::checks::programs::{ProgramError, resolve_program};
use crate::code::state::CodeState;
use redchats_code_core::{MAX_SNAPSHOT_BYTES, resolve};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, State};

static DRAFT_COUNTER: AtomicU64 = AtomicU64::new(0);

/// One resolved editor invocation: pinned program + fixed args.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EditorInvocation {
    pub program: PathBuf,
    pub args: Vec<String>,
}

/// Split one configured editor command line into (program token,
/// fixed args). Whitespace split only — see module docs.
fn split_editor_command(value: &str) -> Option<(String, Vec<String>)> {
    let mut words = value.split_whitespace();
    let program = words.next()?.to_owned();
    Some((program, words.map(str::to_owned).collect()))
}

/// Resolve the editor chain. `visual`/`editor` are the raw env values
/// (`None`/blank = unset). An explicitly configured value that fails
/// resolution is a named refusal (no silent fallback past user
/// configuration); the bare fallbacks try in order.
pub fn resolve_editor(
    visual: Option<&str>,
    editor: Option<&str>,
    prefixes: &[PathBuf],
    executable: &dyn Fn(&Path) -> bool,
) -> Result<EditorInvocation, String> {
    for (source, raw) in [("VISUAL", visual), ("EDITOR", editor)] {
        let Some(raw) = raw.filter(|v| !v.trim().is_empty()) else {
            continue;
        };
        let Some((token, args)) = split_editor_command(raw) else {
            continue;
        };
        let program =
            resolve_program(&token, prefixes, executable).map_err(|e: ProgramError| {
                format!(
                    "external editor from ${source} ({token:?}) unavailable: {e}; \
                 set $VISUAL/$EDITOR to a program under the system prefixes"
                )
            })?;
        return Ok(EditorInvocation { program, args });
    }
    for token in ["sensible-editor", "vi"] {
        if let Ok(program) = resolve_program(token, prefixes, executable) {
            return Ok(EditorInvocation {
                program,
                args: Vec::new(),
            });
        }
    }
    Err(
        "external editor unavailable: no $VISUAL/$EDITOR configured and \
         neither sensible-editor nor vi resolves under the system prefixes"
            .to_owned(),
    )
}

/// Fenced draft path inside `dir` (journal-adjacent `editor-drafts`):
/// resolved through the `code-core` fence like every other host path.
fn draft_path(dir: &Path) -> Result<PathBuf, String> {
    let name = format!(
        "editor-draft-{}-{}.md",
        std::process::id(),
        DRAFT_COUNTER.fetch_add(1, Ordering::Relaxed)
    );
    let target = resolve(dir, Path::new(&name)).map_err(|e| e.to_string())?;
    Ok(target.path().to_path_buf())
}

/// One editor round-trip with injected resolution inputs (the Tauri
/// command passes the real env + system prefixes + executable probe):
/// size-check the draft, write it fenced, spawn argv-array, wait,
/// read back ≤64 KiB. The temp file is removed on every path past
/// creation (best-effort; a leftover names itself and is harmless).
pub fn edit_once(
    text: &str,
    dir: &Path,
    visual: Option<&str>,
    editor: Option<&str>,
    prefixes: &[PathBuf],
    executable: &dyn Fn(&Path) -> bool,
) -> Result<String, String> {
    if text.len() > MAX_SNAPSHOT_BYTES {
        return Err(format!(
            "editor draft is {} bytes (max {MAX_SNAPSHOT_BYTES})",
            text.len()
        ));
    }
    let invocation = resolve_editor(visual, editor, prefixes, executable)?;
    fs::create_dir_all(dir)
        .map_err(|e| format!("cannot create editor draft dir {}: {e}", dir.display()))?;
    let path = draft_path(dir)?;
    let finish = |result: Result<String, String>| {
        let _ = fs::remove_file(&path);
        result
    };
    if let Err(e) = fs::write(&path, text) {
        return finish(Err(format!(
            "cannot write editor draft {}: {e}",
            path.display()
        )));
    }
    let mut command = Command::new(&invocation.program);
    command.args(&invocation.args).arg(&path);
    let status = match command.status() {
        Ok(status) => status,
        Err(e) => {
            return finish(Err(format!(
                "external editor {} unavailable: {e}; check $VISUAL/$EDITOR",
                invocation.program.display()
            )));
        }
    };
    if !status.success() {
        return finish(Err(format!(
            "external editor {} exited with status {status}; draft unchanged",
            invocation.program.display()
        )));
    }
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) => {
            return finish(Err(format!(
                "cannot read edited draft {}: {e}",
                path.display()
            )));
        }
    };
    if bytes.len() > MAX_SNAPSHOT_BYTES {
        return finish(Err(format!(
            "edited text is {} bytes (max {MAX_SNAPSHOT_BYTES})",
            bytes.len()
        )));
    }
    match String::from_utf8(bytes) {
        Ok(text) => finish(Ok(text)),
        Err(e) => finish(Err(format!("edited text is not valid UTF-8: {e}"))),
    }
}

/// `code_open_external_editor(text)` (RP-U23 pin; consumed via bridge
/// `ports/hostSeams.ts` only — EditorSeam `openExternalEditor(text)`).
/// Blocking wait runs off the main thread; failures are named command
/// errors, and an empty edited file returns `""` for the UI-side
/// empty-file rule (draft unchanged).
#[tauri::command]
pub async fn code_open_external_editor(
    app: AppHandle,
    state: State<'_, CodeState>,
    text: String,
) -> Result<String, String> {
    let dir = state.journal_dir(&app)?.join("editor-drafts");
    let visual = std::env::var("VISUAL").ok();
    let editor = std::env::var("EDITOR").ok();
    let prefixes = crate::code::checks::programs::system_prefixes();
    tauri::async_runtime::spawn_blocking(move || {
        edit_once(
            &text,
            &dir,
            visual.as_deref(),
            editor.as_deref(),
            &prefixes,
            &crate::code::checks::programs::is_executable_file,
        )
    })
    .await
    .map_err(|e| format!("external editor task failed: {e}"))?
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-editor-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn script(dir: &Path, name: &str, body: &str) -> PathBuf {
        let path = dir.join(name);
        fs::write(&path, body).unwrap();
        let mut perms = fs::metadata(&path).unwrap().permissions();
        perms.set_mode(0o755);
        fs::set_permissions(&path, perms).unwrap();
        path
    }

    #[test]
    fn editor_round_trip_returns_edited_text_and_cleans_up() {
        let base = temp("roundtrip");
        let editor = script(
            &base,
            "fake-editor",
            "#!/bin/sh\nprintf 'edited-by-test\\n' > \"$1\"\n",
        );
        let drafts = base.join("editor-drafts");
        let got = edit_once(
            "draft\n",
            &drafts,
            Some(editor.to_string_lossy().as_ref()),
            None,
            std::slice::from_ref(&base),
            &crate::code::checks::programs::is_executable_file,
        )
        .unwrap();
        assert_eq!(got, "edited-by-test\n");
        assert!(
            fs::read_dir(&drafts).unwrap().next().is_none(),
            "draft temp file removed after round-trip"
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn missing_and_outside_prefix_editors_refuse_named() {
        let base = temp("refusals");
        let drafts = base.join("editor-drafts");
        let missing = edit_once(
            "draft\n",
            &drafts,
            Some("definitely-missing-editor-xyz"),
            None,
            std::slice::from_ref(&base),
            &crate::code::checks::programs::is_executable_file,
        )
        .unwrap_err();
        assert!(missing.contains("unavailable"), "{missing}");
        // Absolute path outside the pinned prefixes never resolves.
        let outside = edit_once(
            "draft\n",
            &drafts,
            Some("/etc/passwd"),
            None,
            std::slice::from_ref(&base),
            &crate::code::checks::programs::is_executable_file,
        )
        .unwrap_err();
        assert!(outside.contains("VISUAL"), "{outside}");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn nonzero_exit_and_oversize_readback_refuse_named() {
        let base = temp("failures");
        let drafts = base.join("editor-drafts");
        let failing = script(&base, "fail-editor", "#!/bin/sh\nexit 3\n");
        let err = edit_once(
            "draft\n",
            &drafts,
            Some(failing.to_string_lossy().as_ref()),
            None,
            std::slice::from_ref(&base),
            &crate::code::checks::programs::is_executable_file,
        )
        .unwrap_err();
        assert!(err.contains("exited with status"), "{err}");
        let bloated = script(
            &base,
            "bloated-editor",
            "#!/bin/sh\nhead -c 70000 /dev/zero | tr '\\0' 'x' > \"$1\"\n",
        );
        let err = edit_once(
            "draft\n",
            &drafts,
            Some(bloated.to_string_lossy().as_ref()),
            None,
            std::slice::from_ref(&base),
            &crate::code::checks::programs::is_executable_file,
        )
        .unwrap_err();
        assert!(err.contains("max 65536"), "{err}");
        let _ = fs::remove_dir_all(&base);
    }
}
