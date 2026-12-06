use super::paths::{atomic_write, id, resolve};
use std::path::Path;

#[test]
fn rejects_escapes_and_private_paths() {
    let root = Path::new("/tmp/redchats-project");
    assert!(resolve(root, "../secret").is_err());
    assert!(resolve(root, "/etc/passwd").is_err());
    assert!(resolve(root, ".ssh/id_rsa").is_err());
    assert!(resolve(root, "node_modules/x.js").is_err());
    assert!(resolve(root, "src/main.rs").is_ok());
}

#[test]
fn atomic_write_replaces_file() {
    let directory = std::env::temp_dir().join(format!("redchats-code-{}", id()));
    std::fs::create_dir_all(&directory).unwrap();
    let path = directory.join("note.txt");
    atomic_write(&path, b"first").unwrap();
    atomic_write(&path, b"second").unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), b"second");
    std::fs::remove_dir_all(&directory).unwrap();
}

// ---------------------------------------------------------------------------
// Journal replay scenarios (d3 map: smallest useful harness).
//
// Staging uses the real `changes::stage_write` (the same entry `Tool::Write`
// dispatches to). Apply/undo cannot call `code_review`/`code_undo` directly:
// they are Tauri commands taking `State<'_, CodeStore>`, whose tuple field is
// private to the tauri crate, so no `State` can be constructed without a
// Tauri runtime. The helpers below are therefore the closest equivalent below
// that seam: they replay the exact sequence of those commands (revision/phase
// checks, `snapshot` re-validation, Applying/Applied resp. Undoing phases,
// `atomic_write`, record removal) against the same `JournalPath` transaction.
// ---------------------------------------------------------------------------
#[cfg(target_os = "linux")] // `tempfile` is a linux-only dependency (Cargo.toml).
mod journal_replay {
    use std::{fs, path::Path};

    use super::super::{
        changes::stage_write,
        journal::{JournalPath, Phase},
        paths::{atomic_write, resolve, snapshot},
        state::{CodeState, CodeStore},
    };

    fn store(data: &Path, root: &Path) -> (CodeStore, JournalPath) {
        let journal = JournalPath::new(data, "acct", root).unwrap();
        let state = CodeState {
            root: Some(root.to_path_buf()),
            account_id: "acct".to_string(),
            journal: Some(journal.clone()),
            active_run: None,
        };
        (tokio::sync::Mutex::new(state), journal)
    }

    /// Reopen the on-disk journal and report one record's phase.
    fn phase_of(journal: &JournalPath, root: &Path, id: &str) -> Option<Phase> {
        journal
            .open(root)
            .unwrap()
            .data
            .edits
            .get(id)
            .map(|edit| edit.phase)
    }

    fn set_phase(
        tx: &mut super::super::journal::JournalTransaction,
        id: &str,
        phase: Phase,
    ) -> Result<(), String> {
        tx.data
            .edits
            .get_mut(id)
            .ok_or("That edit is no longer available.")?
            .phase = phase;
        tx.save()
    }

    /// Replay of the approve path of `changes::code_review`.
    fn apply(journal: &JournalPath, root: &Path, id: &str, revision: u64) -> Result<(), String> {
        let mut tx = journal.open(root)?;
        let edit = tx
            .data
            .edits
            .get(id)
            .ok_or("That edit is no longer staged.")?;
        if edit.revision != revision {
            return Err(
                "The proposal changed. Review the updated diff before applying or discarding."
                    .into(),
            );
        }
        if edit.phase != Phase::Proposed {
            return Err("This edit is unavailable for approval.".into());
        }
        let path = resolve(root, &edit.path)?;
        let before = edit.before.clone();
        let after = edit.after.clone();
        if snapshot(&path)?.as_deref() != before.as_deref().map(str::as_bytes) {
            return Err("The file changed since review. Open it and stage a fresh edit.".into());
        }
        set_phase(&mut tx, id, Phase::Applying)?;
        if snapshot(&path)?.as_deref() != before.as_deref().map(str::as_bytes) {
            return Err(
                "The file changed while saving review state. Inspect the current file.".into(),
            );
        }
        atomic_write(&path, after.as_bytes())?;
        set_phase(&mut tx, id, Phase::Applied)
    }

    /// Replay of `changes::code_undo`.
    fn undo(journal: &JournalPath, root: &Path, id: &str) -> Result<(), String> {
        let mut tx = journal.open(root)?;
        let edit = tx.data.edits.get(id).ok_or("That edit is not available.")?;
        if edit.phase != Phase::Applied {
            return Err("Only applied edits can be undone.".into());
        }
        let path = resolve(root, &edit.path)?;
        let before = edit.before.clone();
        let after = edit.after.clone();
        if snapshot(&path)?.as_deref() != Some(after.as_bytes()) {
            return Err("The file changed after the edit. Undo is unavailable.".into());
        }
        set_phase(&mut tx, id, Phase::Undoing)?;
        if snapshot(&path)?.as_deref() != Some(after.as_bytes()) {
            return Err(
                "The file changed while saving undo state. Inspect the current file.".into(),
            );
        }
        match before {
            Some(source) => atomic_write(&path, source.as_bytes())?,
            None => fs::remove_file(&path).map_err(|error| error.to_string())?,
        }
        tx.data.edits.remove(id);
        tx.save()
    }

    #[tokio::test]
    async fn stage_apply_persists_and_marks_applied() {
        let root = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        fs::write(root.path().join("note.txt"), "before\n").unwrap();
        let (store, journal) = store(data.path(), root.path());

        let view = stage_write(
            &store,
            "task-1",
            "note.txt".to_string(),
            "after\n".to_string(),
        )
        .await
        .unwrap();
        assert!(!view.created);
        assert_eq!(view.before, "before\n");
        assert_eq!(view.after, "after\n");
        // Staging records a proposal only; the working file is untouched.
        assert_eq!(
            fs::read_to_string(root.path().join("note.txt")).unwrap(),
            "before\n"
        );
        assert_eq!(
            phase_of(&journal, root.path(), &view.id),
            Some(Phase::Proposed)
        );

        apply(&journal, root.path(), &view.id, view.revision).unwrap();

        assert_eq!(
            fs::read_to_string(root.path().join("note.txt")).unwrap(),
            "after\n"
        );
        // Reopening the journal proves the Applied phase was persisted.
        assert_eq!(
            phase_of(&journal, root.path(), &view.id),
            Some(Phase::Applied)
        );
    }

    #[tokio::test]
    async fn apply_then_undo_restores_before_and_removes_record() {
        let root = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        fs::write(root.path().join("note.txt"), "before\n").unwrap();
        let (store, journal) = store(data.path(), root.path());

        let view = stage_write(
            &store,
            "task-1",
            "note.txt".to_string(),
            "after\n".to_string(),
        )
        .await
        .unwrap();
        apply(&journal, root.path(), &view.id, view.revision).unwrap();
        undo(&journal, root.path(), &view.id).unwrap();

        assert_eq!(
            fs::read_to_string(root.path().join("note.txt")).unwrap(),
            "before\n"
        );
        assert_eq!(phase_of(&journal, root.path(), &view.id), None);

        // Created-file branch: undo of a write with no `before` removes the file.
        let created = stage_write(
            &store,
            "task-1",
            "new.txt".to_string(),
            "fresh\n".to_string(),
        )
        .await
        .unwrap();
        assert!(created.created);
        apply(&journal, root.path(), &created.id, created.revision).unwrap();
        assert_eq!(
            fs::read_to_string(root.path().join("new.txt")).unwrap(),
            "fresh\n"
        );
        undo(&journal, root.path(), &created.id).unwrap();
        assert!(!root.path().join("new.txt").exists());
        assert_eq!(phase_of(&journal, root.path(), &created.id), None);
    }

    #[tokio::test]
    async fn stale_proposal_apply_is_rejected_and_file_untouched() {
        let root = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        let file = root.path().join("note.txt");
        fs::write(&file, "v1\n").unwrap();
        let (store, journal) = store(data.path(), root.path());

        let view = stage_write(&store, "task-1", "note.txt".to_string(), "v2\n".to_string())
            .await
            .unwrap();
        // External mutation after staging makes the proposal stale.
        fs::write(&file, "v3-external\n").unwrap();

        // Actual semantics of `code_review`: snapshot re-validation rejects the
        // apply before any phase change, so the record stays Proposed (the
        // Conflict phase is only reached by journal `reconcile` for records
        // left in Applying/Undoing) and the external edit is preserved.
        let error = apply(&journal, root.path(), &view.id, view.revision).unwrap_err();
        assert_eq!(
            error,
            "The file changed since review. Open it and stage a fresh edit."
        );
        assert_eq!(fs::read_to_string(&file).unwrap(), "v3-external\n");
        assert_eq!(
            phase_of(&journal, root.path(), &view.id),
            Some(Phase::Proposed)
        );
    }

    #[test]
    fn resolve_rejects_symlink_and_nested_traversal() {
        // `../secret`, absolute `/etc/passwd`, `.ssh/...` and `node_modules/...`
        // are already covered by `rejects_escapes_and_private_paths` above.
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        fs::write(outside.path().join("secret.txt"), "secret").unwrap();
        std::os::unix::fs::symlink(outside.path(), root.path().join("link")).unwrap();

        assert!(resolve(root.path(), "link/secret.txt").is_err());
        assert!(resolve(root.path(), "link").is_err());
        assert!(resolve(root.path(), "a/../../secret").is_err());
        assert!(
            resolve(
                root.path(),
                outside.path().join("secret.txt").to_str().unwrap()
            )
            .is_err()
        );
        assert!(resolve(root.path(), "src/main.rs").is_ok());
    }
}
