import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronUp, File, LoaderCircle, X } from 'lucide-react';
import type { UploadEntry } from './useLibraryUpload';
export default function LibraryUploadTray({
  entries,
  uploading,
  onCancel,
  onDismiss,
}: {
  entries: UploadEntry[];
  uploading: boolean;
  onCancel: () => void;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  if (!entries.length) return null;
  const saved = entries.filter((e) => e.status === 'saved').length;
  const failed = entries.filter((e) => e.status === 'failed').length;
  const cancelled = entries.filter((e) => e.status === 'cancelled').length;
  const title = uploading
    ? `Uploading ${entries.length} ${entries.length === 1 ? 'file' : 'files'}`
    : failed
      ? `${failed} ${failed === 1 ? 'file needs' : 'files need'} attention`
      : cancelled
        ? 'Upload cancelled'
        : `${saved} ${saved === 1 ? 'upload' : 'uploads'} complete`;
  return createPortal(
    <section className="library-upload-tray" aria-label="File uploads">
      <header>
        <span role="status" aria-live="polite">
          {title}
        </span>
        <span className="library-upload-count">
          {saved}/{entries.length}
        </span>
        <button
          className="icon-button"
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse uploads' : 'Expand uploads'}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        {!uploading && (
          <button className="icon-button" aria-label="Dismiss uploads" onClick={onDismiss}>
            <X size={16} />
          </button>
        )}
      </header>
      {expanded && (
        <ul>
          {entries.map((entry, i) => (
            <li key={i}>
              <span className={`library-upload-icon ${entry.status}`}>
                {entry.status === 'saved' ? (
                  <Check size={15} />
                ) : ['uploading', 'processing'].includes(entry.status) ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <File size={16} />
                )}
              </span>
              <div>
                <strong title={entry.name}>{entry.name}</strong>
                <span>
                  {entry.status === 'uploading'
                    ? `Uploading · ${entry.percent}%`
                    : entry.status === 'processing'
                      ? 'Processing…'
                      : entry.status === 'saved'
                        ? 'Uploaded'
                        : entry.status === 'failed'
                          ? entry.error
                          : entry.status === 'cancelled'
                            ? 'Cancelled'
                            : 'Waiting…'}
                </span>
                {entry.status === 'uploading' && (
                  <progress
                    value={entry.percent}
                    max={100}
                    aria-label={`Uploading ${entry.name}`}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {uploading && (
        <footer>
          <button onClick={onCancel}>Cancel remaining uploads</button>
        </footer>
      )}
    </section>,
    document.body,
  );
}
