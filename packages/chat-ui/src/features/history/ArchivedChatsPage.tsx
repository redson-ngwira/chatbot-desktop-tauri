import { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, ExternalLink, LoaderCircle, Search, Trash2 } from 'lucide-react';
import { useConversationSearch } from '../search/useConversationSearch';
import HistoryConfirmation from './HistoryConfirmation';
import { historyAPI } from './api';
import type { HistoryInput } from './types';
import './history.css';
export default function ArchivedChatsPage({
  onOpen,
  busy = false,
}: {
  onOpen: (id: string) => Promise<void>;
  busy?: boolean;
}) {
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<HistoryInput | null>(null);
  const [mutating, setMutating] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const { results, loading, error, hasMore, loadingMore, loadMore, retry } = useConversationSearch(
    text,
    false,
    'archived',
  );
  const locked = busy || mutating || !!pending;
  useEffect(() => {
    setSelected(new Set());
  }, [text]);
  useEffect(() => {
    setSelected(
      (previous) =>
        new Set([...previous].filter((id) => results.some((hit) => hit.conversation.id === id))),
    );
  }, [results]);
  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < 100) next.add(id);
      return next;
    });
  }
  async function restore(ids: string[]) {
    if (locked || inFlight.current || !ids.length) return;
    inFlight.current = true;
    setMutating(true);
    setActionError('');
    setNotice('');
    try {
      const result = await historyAPI.manage({ action: 'restore', scope: 'selected', ids });
      setSelected(new Set());
      setNotice(`${result.affected} conversations restored.`);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      inFlight.current = false;
      setMutating(false);
    }
  }
  return (
    <section className="settings-panel archived-chats">
      <p className="settings-description">
        Archived chats are hidden from the sidebar. Open one to read it, or restore it to continue
        the conversation.
      </p>
      <label className="archive-search">
        <Search size={16} />
        <input
          type="search"
          aria-label="Search archived chats"
          placeholder="Search archived titles and messages"
          value={text}
          maxLength={200}
          disabled={!!pending}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="archive-toolbar">
        <label>
          <input
            type="checkbox"
            aria-label="Select visible archived chats"
            disabled={locked || !results.length || loading}
            checked={
              !!results.length &&
              results.slice(0, 100).every((hit) => selected.has(hit.conversation.id))
            }
            onChange={(event) =>
              setSelected(
                event.target.checked
                  ? new Set(results.slice(0, 100).map((hit) => hit.conversation.id))
                  : new Set(),
              )
            }
          />
          Select visible
        </label>
        <span>{selected.size} selected (maximum 100)</span>
        <button
          className="secondary-button small"
          disabled={locked || !selected.size}
          onClick={() => void restore([...selected])}
        >
          Restore selected
        </button>
        <button
          className="danger-button small"
          disabled={locked || !selected.size}
          onClick={() => setPending({ action: 'delete', scope: 'selected', ids: [...selected] })}
        >
          Delete selected
        </button>
      </div>
      {pending && (
        <HistoryConfirmation
          input={pending}
          count={pending.ids?.length ?? 0}
          onCancel={() => setPending(null)}
          onDone={(affected) => {
            setPending(null);
            setSelected(new Set());
            setNotice(`${affected} conversations deleted.`);
          }}
        />
      )}
      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}
      {notice && (
        <p className="settings-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button className="secondary-button small" onClick={retry}>
            Try again
          </button>
        </div>
      )}
      {loading ? (
        <p className="archive-loading" role="status">
          <LoaderCircle size={18} className="spin" />
          Loading archived chats…
        </p>
      ) : !results.length && !error ? (
        <p className="archive-empty">
          {text.trim() ? 'No archived conversations match this search.' : 'No archived chats yet.'}
        </p>
      ) : (
        <ul className="archive-list">
          {results.map((hit) => (
            <li key={hit.conversation.id}>
              <input
                type="checkbox"
                aria-label={`Select ${hit.conversation.title}`}
                checked={selected.has(hit.conversation.id)}
                disabled={locked || (!selected.has(hit.conversation.id) && selected.size >= 100)}
                onChange={() => toggle(hit.conversation.id)}
              />
              <button
                className="archive-open"
                disabled={busy || !!pending}
                onClick={() => void onOpen(hit.conversation.id)}
              >
                <strong>{hit.conversation.title}</strong>
                <small>
                  {text.trim() && hit.excerpt
                    ? hit.excerpt
                    : `Archived ${new Date(hit.conversation.archivedAt ?? 0).toLocaleDateString()}`}
                </small>
              </button>
              <div className="archive-row-actions">
                <button
                  className="icon-button"
                  aria-label={`Open ${hit.conversation.title}`}
                  disabled={busy || !!pending}
                  onClick={() => void onOpen(hit.conversation.id)}
                >
                  <ExternalLink size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={`Restore ${hit.conversation.title}`}
                  disabled={locked}
                  onClick={() => void restore([hit.conversation.id])}
                >
                  <ArchiveRestore size={16} />
                </button>
                <button
                  className="icon-button danger-text"
                  aria-label={`Delete ${hit.conversation.title}`}
                  disabled={locked}
                  onClick={() =>
                    setPending({ action: 'delete', scope: 'selected', ids: [hit.conversation.id] })
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loading && hasMore && (
        <button
          className="secondary-button small"
          disabled={loadingMore || !!pending}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Loading…' : 'Load more archived chats'}
        </button>
      )}
    </section>
  );
}
