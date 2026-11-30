import { useEffect, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { Conversation } from '../../shared/types';
export default function ProjectChats({
  id,
  busy,
  onOpen,
}: {
  id: string;
  busy: boolean;
  onOpen: (id: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(
      () => {
        void workspace
          .projectConversations(id, query, page, controller.signal)
          .then((values) => {
            if (controller.signal.aborted) return;
            setItems((previous) =>
              page
                ? [...previous, ...values.filter((v) => !previous.some((p) => p.id === v.id))]
                : values,
            );
            setMore(values.length === 30);
            setLoading(false);
          })
          .catch((e) => {
            if (!controller.signal.aborted) {
              setError(e.message);
              setLoading(false);
            }
          });
      },
      query ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, query, page, retry]);
  return (
    <section className="project-section">
      <div className="project-toolbar">
        <input
          aria-label="Search project chats"
          placeholder="Search chats in this project"
          maxLength={200}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
            setItems([]);
          }}
        />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={() => setRetry((v) => v + 1)}>Retry</button>
        </p>
      )}
      <div className="project-chat-list">
        {items.map((c) => (
          <button key={c.id} disabled={busy} onClick={() => void onOpen(c.id)}>
            <strong>{c.title}</strong>
            <small>
              {c.archived ? 'Archived · ' : ''}
              {new Date(c.updatedAt).toLocaleDateString()}
            </small>
          </button>
        ))}
      </div>
      {loading && <p role="status">Loading chats…</p>}
      {!loading && !error && !items.length && (
        <p className="field-help">
          {query ? 'No matching chats.' : 'Start your first conversation in this project.'}
        </p>
      )}
      {more && !error && (
        <button
          className="secondary-button"
          disabled={loading}
          onClick={() => setPage((v) => v + 30)}
        >
          Load more chats
        </button>
      )}
    </section>
  );
}
