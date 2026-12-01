import { useEffect, useState } from 'react';
import { Folder, MoreHorizontal, Plus } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';

type FolderItem = { id: string; name: string; count: number };

export default function Folders() {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  useEffect(() => {
    void libraryAPI.folders().then(setFolders).catch(() => setFolders([]));
  }, []);
  return (
    <div className="libnew-folders">
      {folders.length > 0 && (
        <section className="libnew-folder-section">
          <strong>Folders</strong>
          <div className="libnew-folder-row">
            {folders.map((folder) => (
              <button key={folder.id} className="libnew-folder-card">
                <Folder size={22} />
                <span>{folder.name}</span>
                <small>{folder.count} files</small>
                <MoreHorizontal size={15} />
              </button>
            ))}
          </div>
        </section>
      )}
      <button className="libnew-add-folder" disabled>
        <Plus size={15} /> Add folder
      </button>
    </div>
  );
}
