import { useState } from 'react';
import { History, RotateCcw, Trash2 } from 'lucide-react';
import { deleteCheckpoint, restoreCheckpoint, useCheckpoints } from './checkpointHost.ts';

function checkpointDate(label: string): string {
  const epoch = /^unix-(\d+)$/.exec(label);
  if (!epoch) return label;
  const date = new Date(Number(epoch[1]) * 1_000);
  return Number.isNaN(date.valueOf()) ? label : date.toLocaleString();
}

/**
 * Pre-edit checkpoints (Cursor timeline parity): the host snapshots
 * a file before the agent edits it; this section lists those
 * snapshots with honest restore/delete. Restore reverts files only
 * — the conversation and journal are untouched — and the parent
 * reloads `code_changes` afterwards via `onRestored`.
 */
export function CheckpointSection({ onRestored }: { onRestored?: () => void }) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const state = useCheckpoints(reloadNonce);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (state.status === 'fixture') return null;

  const run = async (id: string, action: 'restore' | 'delete'): Promise<void> => {
    if (busyId !== null) return;
    setBusyId(id);
    setMessage(null);
    try {
      if (action === 'restore') {
        await restoreCheckpoint(id);
        setMessage('Checkpoint restored. Files reverted to that snapshot.');
        onRestored?.();
      } else {
        await deleteCheckpoint(id);
        setMessage('Checkpoint deleted.');
      }
      setReloadNonce((n) => n + 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rp-checkpoints" aria-label="Checkpoints">
      <div className="rp-checkpoints-head">
        <History size={13} aria-hidden />
        <span>Checkpoints</span>
      </div>
      {state.status === 'loading' ? <div className="rp-checkpoints-empty">Loading checkpoints…</div> : null}
      {state.status === 'error' ? (
        <div className="rp-checkpoints-empty" role="alert">{state.error}</div>
      ) : null}
      {state.status === 'ready' && state.checkpoints.length === 0 ? (
        <div className="rp-checkpoints-empty">No checkpoints for this workspace yet.</div>
      ) : null}
      {state.status === 'ready' ? state.checkpoints.map((checkpoint) => (
        <div className="rp-checkpoint-row" key={checkpoint.id}>
          <span className="rp-checkpoint-path">{checkpoint.path}</span>
          <span className="rp-checkpoint-meta">{checkpoint.sizeBytes.toLocaleString()} B · {checkpointDate(checkpoint.created)}</span>
          <button
            type="button" className="rp-btn" disabled={busyId !== null}
            title={`Restore ${checkpoint.path} from this checkpoint`}
            onClick={() => void run(checkpoint.id, 'restore')}
          >
            <RotateCcw size={12} aria-hidden /> Restore
          </button>
          <button
            type="button" className="rp-btn" disabled={busyId !== null}
            aria-label={`Delete checkpoint for ${checkpoint.path}`}
            onClick={() => void run(checkpoint.id, 'delete')}
          >
            <Trash2 size={12} aria-hidden />
          </button>
        </div>
      )) : null}
      {message ? <div className="rp-checkpoints-msg" role="status">{message}</div> : null}
    </section>
  );
}
