import { useFileURL } from '../../shared/ui/PrivateMedia';
import FileMenu from './FileMenu';
import { iconFor, toneFor } from './fileIcons';
import type { LibraryFile } from '../library/types';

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
  const Icon = iconFor(file);
  const tone = toneFor(file);
  const isImage = tone === 'image';
  return (
    <article className={`libnew-card libnew-${tone}`}>
      {!isImage && (
        <div className="libnew-card-head">
          <Icon size={14} />
          <button className="libnew-card-name" onClick={onOpen} title={file.name}>{file.name}</button>
          <FileMenu file={file} userId={userId} busy={busy} onError={onError} />
        </div>
      )}
      <button className="libnew-card-visual" onClick={onOpen} aria-label={`Open ${file.name}`}>
        {isImage && media.url ? (
          <img src={media.url} alt={file.name} />
        ) : (
          <Icon size={54} strokeWidth={1.3} />
        )}
        <span className="libnew-checkbox" />
        {isImage && (
          <span className="libnew-image-menu">
            <FileMenu file={file} userId={userId} busy={busy} onError={onError} />
          </span>
        )}
        {showSource && <span className="libnew-source-badge">G</span>}
        <span className="libnew-date">{new Date(file.createdAt).toLocaleDateString()}</span>
      </button>
    </article>
  );
}
