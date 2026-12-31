import { type ReactNode } from 'react';
import { FileText, FileSpreadsheet, Music, Star, Presentation, Code2, Video, Archive } from 'lucide-react';
import LibraryFileMenu from './LibraryFileMenu';
import { fileSize } from '../../shared/lib/fileSize';
import LibraryThumbnail from './LibraryThumbnail';
import { filePresentation, shortDate } from './filePresentation';
import type { LibraryFile } from './types';
export default function LibraryItem({
  file,
  href,
  userId,
  busy,
  onOpen,
  onError,
}: {
  file: LibraryFile;
  href?: string;
  userId: string;
  busy: boolean;
  onOpen: (id: string) => void;
  onError: (error: string) => void;
}) {
  const kind = filePresentation(file);
  const Icon =
    file.mime.includes('presentationml') ? Presentation :
    file.mime.startsWith('video/') ? Video :
    file.mime === 'application/zip' ? Archive :
    kind.tone === 'text' ? Code2 :
    kind.tone === 'spreadsheet' ? FileSpreadsheet : kind.tone === 'audio' ? Music : FileText;
  return (
    <article className={`library-tile library-type-${kind.tone}`} role="listitem">
      <div className="library-visual">
        {kind.tone === 'image' ? (
          <LibraryThumbnail id={file.id} name={file.name} />
        ) : (
          <div className="library-file-symbol">
            <span className="library-document-mark">
              <Icon size={42} strokeWidth={1.35} />
            </span>
            <span>{file.name.includes('.') ? file.name.split('.').pop()?.slice(0, 8).toUpperCase() : kind.label}</span>
          </div>
        )}
        <FileLink
          href={href}
          className="library-preview-hit"
          aria-label={`Preview ${file.name}`}
          onClick={() => onOpen(file.id)}
        />
        {file.starred && (
          <span className="library-star-marker" aria-label="Favorite">
            <Star size={13} fill="currentColor" />
          </span>
        )}
      </div>
      <div className="library-tile-info">
        <FileLink
          href={href}
          className="library-file-name"
          onClick={() => onOpen(file.id)}
          title={file.name}
        >
          {file.name}
        </FileLink>
        <p className="library-tile-secondary">
          <span>{kind.label}</span>
          <span>{fileSize(file.size)}</span>
        </p>
        <small className="library-tile-date">
          <time dateTime={new Date(file.createdAt).toISOString()}>{shortDate(file.createdAt)}</time>
          <span>{file.origin === 'generated' ? 'Generated' : 'Uploaded'}</span>
        </small>
        <div className="library-tile-actions">
          <LibraryFileMenu file={file} userId={userId} busy={busy} onError={onError} />
        </div>
      </div>
    </article>
  );
}

function FileLink({
  href,
  onClick,
  children,
  ...props
}: {
  href?: string;
  onClick: () => void;
  children?: ReactNode;
  className?: string;
  title?: string;
  'aria-label'?: string;
}) {
  return href ? (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        onClick();
      }}
    >
      {children}
    </a>
  ) : (
    <button {...props} type="button" onClick={onClick}>
      {children}
    </button>
  );
}
