import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import './workerPatchReview.css';

interface Patch {
  diff: string;
  digest: string;
  target: string;
  applied: boolean;
}

export function WorkerPatchReview({ reviewId }: { reviewId: string }) {
  const [patch, setPatch] = useState<Patch>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);

  const review = async () => {
    setOpen(true);
    setBusy(true);
    setError(undefined);
    setPatch(undefined);
    try {
      setPatch(await invoke<Patch>('code_review_worker_changes', { reviewId }));
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!patch) return;
    setBusy(true);
    setError(undefined);
    try {
      await invoke('code_apply_worker_changes', { reviewId, digest: patch.digest });
      setPatch({ ...patch, applied: true });
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cm-worker-review">
      <div className="cm-worker-review-actions">
        <button type="button" aria-expanded={open} disabled={busy}
          onClick={() => open ? setOpen(false) : void review()}>
          {open ? 'Hide worktree changes' : 'Review worktree changes'}
        </button>
        {open && patch && !patch.applied && patch.diff ? (
          <button type="button" disabled={busy} onClick={() => void apply()}>Apply changes</button>
        ) : null}
        {open && error ? <button type="button" disabled={busy} onClick={() => void review()}>Refresh diff</button> : null}
      </div>
      {open ? <>
        {busy ? <p role="status">{patch ? 'Applying changes…' : 'Loading worktree changes…'}</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {patch?.applied ? <p role="status">Applied to {patch.target}</p> : null}
        {patch && !patch.applied ? <p>Apply to {patch.target}</p> : null}
        {patch?.diff ? <pre aria-label="Worker diff">{patch.diff}</pre> : null}
        {patch && !patch.diff ? <p>This worktree has no changes.</p> : null}
      </> : null}
    </div>
  );
}
