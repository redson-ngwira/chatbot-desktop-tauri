import { useState } from 'react';
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { useHistoryStats } from './useHistoryStats';
import HistoryConfirmation from './HistoryConfirmation';
import type { HistoryInput } from './types';
import './history.css';
export default function HistoryControls({
  onArchived,
  busy = false,
}: {
  onArchived: () => void;
  busy?: boolean;
}) {
  const { stats, error, reload } = useHistoryStats();
  const [pending, setPending] = useState<HistoryInput | null>(null);
  const [notice, setNotice] = useState('');
  return (
    <section className="settings-panel history-controls">
      <h2>Conversation history</h2>
      <p className="settings-description">
        Archiving keeps a chat’s messages and moves it out of the sidebar.
      </p>
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button className="secondary-button small" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {!stats && !error && <p role="status">Loading history…</p>}
      {stats && (
        <>
          <p className="history-counts">
            {stats.active.toLocaleString()} active · {stats.archived.toLocaleString()} archived
          </p>
          <div className="history-control-buttons">
            <button className="secondary-button small" disabled={!!pending} onClick={onArchived}>
              <Archive size={15} />
              Manage archived chats
            </button>
            <button
              className="secondary-button small"
              disabled={busy || !!pending || !stats.active}
              onClick={() => {
                setNotice('');
                setPending({ action: 'archive', scope: 'active' });
              }}
            >
              <Archive size={15} />
              Archive all chats
            </button>
            <button
              className="secondary-button small"
              disabled={busy || !!pending || !stats.archived}
              onClick={() => {
                setNotice('');
                setPending({ action: 'restore', scope: 'archived' });
              }}
            >
              <ArchiveRestore size={15} />
              Restore all archived chats
            </button>
            <button
              className="danger-button small"
              disabled={busy || !!pending || !stats.total}
              onClick={() => {
                setNotice('');
                setPending({ action: 'delete', scope: 'all' });
              }}
            >
              <Trash2 size={15} />
              Delete all chats
            </button>
          </div>
          {pending && (
            <HistoryConfirmation
              input={pending}
              count={
                pending.scope === 'all'
                  ? stats.total
                  : pending.scope === 'active'
                    ? stats.active
                    : stats.archived
              }
              onCancel={() => setPending(null)}
              onDone={(affected) => {
                setPending(null);
                setNotice(`${affected.toLocaleString()} conversations updated.`);
              }}
            />
          )}
        </>
      )}
      {notice && (
        <p className="settings-success" role="status">
          {notice}
        </p>
      )}
      {busy && <p className="field-help">Stop the active response before changing history.</p>}
    </section>
  );
}
