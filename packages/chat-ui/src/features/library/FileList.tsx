import { iconFor, toneFor } from './fileIcons';
import FileMenu from './FileMenu';
import type { LibraryFile } from '../library/types';

function ago(timestamp: number) {
  const hours = Math.max(1, Math.round((Date.now() - timestamp) / 3_600_000));
  if (hours < 24) return `Modified ${hours}h ago`;
  const days = Math.round(hours / 24);
  return `Modified ${days}d ago`;
}

export default function FileList({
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
  return (
    <div className="libnew-list" role="table" aria-label="Files">
      <div className="libnew-list-head" role="row">
        <span aria-label="Select" />
        <span>Name</span>
        <span>Last activity</span>
        <span aria-label="Actions" />
      </div>
      {files.map((file) => {
        const Icon = iconFor(file);
        const tone = toneFor(file);
        return (
          <div className="libnew-list-row" role="row" key={file.id}>
            <span className="libnew-list-check" role="cell" />
            <button role="cell" className="libnew-list-name" onClick={() => onOpen(file.id)}>
              <span className={`libnew-list-icon libnew-${tone}`}>
                <Icon size={17} />
              </span>
              {file.name}
            </button>
            <span role="cell" className="libnew-list-activity">{ago(file.createdAt)}</span>
            <span role="cell">
              <FileMenu file={file} userId={userId} busy={busy} onError={onError} />
            </span>
          </div>
        );
      })}
      {!files.length && <p role="status">No files yet.</p>}
    </div>
  );
}
