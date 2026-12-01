import { useEffect, useState } from 'react';
import { Folder, MoreHorizontal, Plus } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';
import { libraryChanged } from './events';
import Card from './Card';
import type { LibraryFile } from '../library/types';

type FolderItem = { id: string; name: string; count: number };

export default function Folders({
  files,
  onOpen,
  userId,
  busy = false,
  onError,
}: {
  files: LibraryFile[];
  onOpen: (id: string) => void;
  userId: string;
  busy?: boolean;
  onError?: (error: string) => void;
}) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  async function load() {
    try {
      setFolders(await libraryAPI.folders());
    } catch {
      setFolders([]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    const value = name.trim();
    if (!value) return;
    try {
      await libraryAPI.saveFolder('', value, 0);
      libraryChanged(userId);
      setName('');
      setCreating(false);
      await load();
    } catch (failure) {
      onError?.(failure instanceof Error ? failure.message : 'Could not create the folder.');
    }
  }
  return (
    <div className="libnew-folders">
      <header className="libnew-folder-crumb">
        <span>Library</span> <span>›</span> <strong>Google Drive</strong>
      </header>
      <section>
        <h2>Folders</h2>
        <div className="libnew-folder-row">
          <button className="libnew-folder-card libnew-source-card">
            <span className="libnew-drive-mark">G</span>
            <span>Google Drive</span>
            <MoreHorizontal size={15} />
          </button>
          {folders.map((folder) => (
            <button key={folder.id} className="libnew-folder-card">
              <Folder size={22} />
              <span>{folder.name}</span>
              <small>{folder.count} files</small>
              <MoreHorizontal size={15} />
            </button>
          ))}
          {creating ? (
            <form
              className="libnew-folder-card libnew-add-card"
              onSubmit={(event) => {
                event.preventDefault();
                void create();
              }}
            >
              <input
                autoFocus
                aria-label="Folder name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Folder name"
                disabled={busy}
              />
              <button type="submit" disabled={busy || !name.trim()}>Create</button>
              <button type="button" onClick={() => setCreating(false)}>Cancel</button>
            </form>
          ) : (
            <button className="libnew-folder-card libnew-add-card" onClick={() => setCreating(true)}>
              <Plus size={18} /> New folder
            </button>
          )}
        </div>
      </section>
      <section>
        <h2>Items</h2>
        <div className="libnew-grid">
          {files.map((file) => (
            <Card
              key={file.id}
              file={file}
              onOpen={() => onOpen(file.id)}
              showSource
              userId={userId}
              busy={busy}
              onError={onError}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
