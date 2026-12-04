import { useState } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { Folder, FolderPlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import Modal from './LibraryDialog';
import { libraryAPI } from '../../shared/graphql/library';
import type { LibraryFolder, useLibraryFolders } from './useLibraryFolders';
export default function LibraryFolders({
  state,
  browsing,
  busy,
  onOpen,
  onWorking,
  creating,
  query,
  sort,
  layout,
  onClear,
  onCloseCreate,
}: {
  state: ReturnType<typeof useLibraryFolders>;
  browsing: boolean;
  busy: boolean;
  onOpen: (id: string) => void;
  onWorking: (value: boolean) => void;
  creating: boolean;
  query: string;
  sort: 'newest' | 'oldest' | 'name';
  layout: 'grid' | 'list';
  onClear: () => void;
  onCloseCreate: () => void;
}) {
  const [editing, setEditing] = useState<LibraryFolder | null>(null),
    [deleting, setDeleting] = useState<LibraryFolder | null>(null);
  const [name, setName] = useState(''),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  const close = () => {
    if (working) return;
    setEditing(null);
    setDeleting(null);
    setError('');
    setName('');
    onCloseCreate();
  };
  const save = async () => {
    if (working || busy || !name.trim()) return;
    setWorking(true);
    onWorking(true);
    setError('');
    try {
      const folder = await libraryAPI.saveFolder(editing?.id || '', name, editing?.revision || 0);
      state.changed();
      setEditing(null);
      setName('');
      onCloseCreate();
      if (!editing?.id) onOpen(folder.id);
    } catch (e) {
      setError((e as Error).message);
      state.reload();
    } finally {
      setWorking(false);
      onWorking(false);
    }
  };
  const remove = async () => {
    if (!deleting || working || busy) return;
    setWorking(true);
    onWorking(true);
    setError('');
    try {
      await libraryAPI.deleteFolder(deleting.id, deleting.revision);
      state.changed();
      setDeleting(null);
    } catch (e) {
      setError((e as Error).message);
      state.reload();
    } finally {
      setWorking(false);
      onWorking(false);
    }
  };
  const visible = state.items
    .filter((f) => f.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'oldest'
          ? a.createdAt - b.createdAt
          : b.createdAt - a.createdAt,
    );
  return (
    <>
      {browsing && state.error && (
        <p className="form-error" role="alert">
          {state.error} <button onClick={state.reload}>Retry</button>
        </p>
      )}
      {browsing &&
        (state.loading && !state.items.length ? (
          <p className="library-folder-loading" role="status">
            Loading folders…
          </p>
        ) : !visible.length && !state.error ? (
          <div className="library-empty">
            <FolderPlus size={28} strokeWidth={1.4} />
            <h2>{query.trim() ? 'No matching folders' : 'Create your first folder'}</h2>
            <p>
              {query.trim()
                ? 'Try another name or clear your search.'
                : 'Keep related files together in your library.'}
            </p>
            <button
              className="library-new-button"
              disabled={busy}
              onClick={() => {
                if (query.trim()) {
                  onClear();
                  return;
                }
                setName('');
                setEditing({ id: '', name: '', revision: 0, createdAt: 0, count: 0 });
              }}
            >
              {query.trim() ? 'Clear search' : 'Create folder'}
            </button>
          </div>
        ) : (
          <div className={`library-folder-grid ${layout === 'list' ? 'library-folders-list' : ''}`}>
            {visible.map((folder) => (
              <article className="library-folder-card" key={folder.id}>
                <button
                  type="button"
                  className="library-folder-open"
                  disabled={busy}
                  onClick={() => onOpen(folder.id)}
                >
                  <Folder size={32} strokeWidth={1.3} />
                  <strong>{folder.name}</strong>
                  <span>
                    {folder.count} {folder.count === 1 ? 'file' : 'files'}
                  </span>
                </button>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    className="icon-button"
                    aria-label={`Options for ${folder.name}`}
                    disabled={busy}
                  >
                    <MoreHorizontal size={18} />
                  </Dropdown.Trigger>
                  <Dropdown.Portal>
                    <Dropdown.Content
                      className="library-menu"
                      align="end"
                      sideOffset={6}
                      onCloseAutoFocus={(e) => {
                        if (editing || deleting) e.preventDefault();
                      }}
                    >
                      <Dropdown.Item
                        onSelect={() => {
                          setEditing(folder);
                          setName(folder.name);
                          setError('');
                        }}
                      >
                        <Pencil size={16} />
                        Rename
                      </Dropdown.Item>
                      <Dropdown.Item
                        className="danger-text"
                        onSelect={() => {
                          setDeleting(folder);
                          setError('');
                        }}
                      >
                        <Trash2 size={16} />
                        Delete folder
                      </Dropdown.Item>
                    </Dropdown.Content>
                  </Dropdown.Portal>
                </Dropdown.Root>
              </article>
            ))}
          </div>
        ))}
      {(creating || editing) && (
        <Modal title={editing?.id ? 'Rename folder' : 'New folder'} onClose={close}>
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              Folder name
              <input
                data-autofocus
                required
                maxLength={100}
                value={name}
                disabled={working}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="library-dialog-actions">
              <button type="button" className="secondary-button" disabled={working} onClick={close}>
                Cancel
              </button>
              <button className="library-new-button" disabled={working || busy || !name.trim()}>
                {working ? 'Saving…' : editing?.id ? 'Save name' : 'Create folder'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal title="Delete folder?" onClose={close}>
          <p className="library-dialog-copy">
            Delete “{deleting.name}”? Its files will stay in your library and in their
            conversations.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="library-dialog-actions">
            <button className="secondary-button" disabled={working} onClick={close}>
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={working || busy}
              onClick={() => void remove()}
            >
              {working ? 'Deleting…' : 'Delete folder'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
