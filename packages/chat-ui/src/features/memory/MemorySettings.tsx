import { useEffect, useState } from 'react';
import { Bookmark, Pencil, Trash2, X } from 'lucide-react';
import MemoryOverview from './MemoryOverview';
import { workspace } from '../../shared/graphql/workspace';
import type { MemoryFieldsFragment } from '../../shared/graphql/generated';

export default function MemorySettings() {
  const [items, setItems] = useState<MemoryFieldsFragment[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('preference');
  const [editing, setEditing] = useState<string>();
  const [filter, setFilter] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    workspace
      .memory(controller.signal)
      .then((state) => {
        setItems(state.items);
        setEnabled(state.enabled);
        setAutomatic(state.automatic);
        setLoading(false);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, []);
  async function change(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setEditing(undefined);
    setContent('');
    setCategory('preference');
  }
  const visible = items.filter((item) => item.content.toLowerCase().includes(filter.toLowerCase()));
  return (
    <section className="settings-section memory-settings">
      <h3>
        <Bookmark size={18} /> Memory across chats
      </h3>
      <p className="field-help">
        Redchats can remember useful details as you chat. You can also say “remember this” or
        “forget that” in a conversation. Review, correct, or delete saved memories here.
      </p>
      {loading ? (
        <p role="status">Loading memory…</p>
      ) : (
        <>
          <label className="memory-toggle">
            <input
              type="checkbox"
              checked={enabled}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.checked;
                const previous = enabled;
                setEnabled(next);
                void change(async () => {
                  try {
                    setEnabled(await workspace.setMemoryEnabled(next));
                  } catch (error) {
                    setEnabled(previous);
                    throw error;
                  }
                });
              }}
            />{' '}
            Use saved memories in responses
          </label>
          <p className="field-help">
            {enabled
              ? 'Memory is on. Relevant facts, projects, and general preferences may be sent to your selected model.'
              : 'Memory is paused. Saved items stay here and are not supplied to new responses.'}
          </p>
          <label className="memory-toggle">
            <input
              type="checkbox"
              checked={automatic}
              disabled={busy || !enabled}
              onChange={(e) => {
                const next = e.target.checked;
                const previous = automatic;
                setAutomatic(next);
                void change(async () => {
                  try {
                    setAutomatic(await workspace.setAutomaticMemory(next));
                  } catch (error) {
                    setAutomatic(previous);
                    throw error;
                  }
                });
              }}
            />
            Learn and update memory automatically
          </label>
          <p className="field-help">
            {automatic && enabled
              ? 'Automatic learning is on. Redchats reviews new chat messages in the background and shows when memory changes.'
              : 'Automatic learning is off or paused. Explicit memory requests still work when saved memory is enabled.'}{' '}
            Only your own new message text is reviewed; files, web results, and model replies are
            excluded. This uses an additional model request and provider credits. Turning off “Use
            memory” in the composer excludes memory use, updates, and past-chat search for that
            response.
          </p>
          <MemoryOverview items={items} />
          <details className="memory-review-tools">
            <summary>Review and manage individual memories</summary>
            {editing && (
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  void change(async () => {
                    const item = await workspace.saveMemory(content, category, editing);
                    setItems((previous) => [
                      item,
                      ...previous.filter((value) => value.id !== item.id),
                    ]);
                    reset();
                    setNotice('Memory saved.');
                  });
                }}
              >
                <label>
                  Edit memory
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="For example: I prefer concise answers and Go examples."
                    required
                  />
                </label>
                <label>
                  Memory type
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    <option value="preference">General preference</option>
                    <option value="fact">Personal fact</option>
                    <option value="project">Project context</option>
                  </select>
                </label>
                <p className="field-help">
                  Correct the saved detail here, or tell Redchats what changed in a conversation.
                </p>
                <div className="memory-actions">
                  <button
                    className="primary-button small"
                    disabled={busy || !content.trim()}
                    type="submit"
                  >
                    Save changes
                  </button>
                  {editing && (
                    <button className="text-link" type="button" disabled={busy} onClick={reset}>
                      <X size={14} /> Cancel edit
                    </button>
                  )}
                </div>
              </form>
            )}
            <label className="memory-search">
              Search memories
              <input value={filter} onChange={(e) => setFilter(e.target.value)} type="search" />
            </label>
            <p className="field-help">{items.length} / 100 saved</p>
            <ul className="memory-list">
              {visible.map((item) => (
                <li key={item.id}>
                  <div>
                    <span className="memory-category">
                      {item.category} ·{' '}
                      {item.origin === 'automatic' ? 'Learned automatically' : 'Saved by you'}
                    </span>
                    <p>{item.content}</p>
                    <span className="field-help">
                      {item.sourceMessageId ? 'Saved from your message · ' : ''}
                      {new Date(item.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="memory-actions">
                    <button
                      className="icon-button"
                      aria-label={`Edit memory: ${item.content}`}
                      disabled={busy}
                      onClick={() => {
                        setEditing(item.id);
                        setContent(item.content);
                        setCategory(item.category);
                      }}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`Delete memory: ${item.content}`}
                      disabled={busy}
                      onClick={() =>
                        void change(async () => {
                          await workspace.deleteMemory(item.id);
                          setItems((previous) => previous.filter((value) => value.id !== item.id));
                          if (editing === item.id) reset();
                          setNotice('Memory deleted.');
                        })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {!visible.length && (
              <p className="field-help">
                {items.length ? 'No matching memories.' : 'No saved memories yet.'}
              </p>
            )}
            {!!items.length &&
              (confirmClear ? (
                <div className="memory-clear">
                  <p>Delete all saved memories and pause memory? This cannot be undone.</p>
                  <button
                    className="text-link danger"
                    disabled={busy}
                    onClick={() =>
                      void change(async () => {
                        await workspace.clearMemory();
                        setItems([]);
                        setEnabled(false);
                        setAutomatic(false);
                        setConfirmClear(false);
                        reset();
                        setNotice('All memories deleted. Memory is paused.');
                      })
                    }
                  >
                    Delete all memories
                  </button>
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  className="text-link danger"
                  disabled={busy}
                  onClick={() => setConfirmClear(true)}
                >
                  Clear all memories…
                </button>
              ))}
          </details>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="field-help">
          {notice}
        </p>
      )}
      <p className="fine-print">
        Saved memories are separate from chat history. Deleting a chat keeps its saved memories;
        deleting memory prevents future use but does not erase mentions in past responses. A
        response already in progress may have received memory. Turn off “Use memory” in the composer
        to exclude memory for a response; the chat is still saved. Account instructions remain
        active separately.
      </p>
    </section>
  );
}
