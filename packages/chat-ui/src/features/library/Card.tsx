import { useFileURL } from '../../shared/ui/PrivateMedia';
import FileMenu from './FileMenu';
import FileTypeIcon, { fileKind } from './FileTypeIcon';
import type { LibraryFile } from './types';

function modified(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export default function Card({
  file,
  onOpen,
  showSource = false,
  userId,
  busy = false,
  onError,
}: {
  file: LibraryFile;
  onOpen: () => void;
  showSource?: boolean;
  userId: string;
  busy?: boolean;
  onError?: (error: string) => void;
}) {
  const media = useFileURL(`/api/uploads/${file.id}`);
  const kind = fileKind(file);
  const isImage = kind === 'image';
  const menu = <FileMenu file={file} userId={userId} busy={busy} onError={onError} />;
  return (
    <article className={`libnew-card libnew-${kind}${showSource ? ' show-source' : ''}`}>
      {!isImage && (
        <div className="libnew-card-head">
          <button className="libnew-card-name" onClick={onOpen} title={file.name}>
            {file.name}
          </button>
          <span className="libnew-card-menu-slot">{menu}</span>
        </div>
      )}
      <button className="libnew-card-visual" onClick={onOpen} aria-label={`Open ${file.name}`}>
        {isImage && media.url ? (
          <img src={media.url} alt="" />
        ) : (
          <FileTypeIcon file={file} size={54} />
        )}
        {isImage && <span className="libnew-image-menu">{menu}</span>}
        {showSource && <span className="libnew-source-badge">G</span>}
        {!isImage && <span className="libnew-card-foot">Modified {modified(file.createdAt)}</span>}
        <span className="libnew-checkbox" />
      </button>
    </article>
  );
}
