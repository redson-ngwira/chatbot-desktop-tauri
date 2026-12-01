import { useEffect, useState } from 'react';
import { Folder, MoreHorizontal, Plus } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';
import Card from './Card';
import type { LibraryFile } from '../library/types';

type FolderItem = { id: string; name: string; count: number };

export default function Folders({
  files,
  onOpen,
}: {
  files: LibraryFile[];
  onOpen: (id: string) => void;
}) {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  useEffect(() => {
    void libraryAPI.folders().then(setFolders).catch(() => setFolders([]));
  }, []);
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
          <button className="libnew-folder-card libnew-add-card" disabled>
            <Plus size={18} /> New folder
          </button>
        </div>
      </section>
      <section>
        <h2>Items</h2>
        <div className="libnew-grid">
          {files.map((file) => (
            <Card key={file.id} file={file} onOpen={() => onOpen(file.id)} showSource />
          ))}
        </div>
      </section>
    </div>
  );
}
