import LibraryImagePreview from './LibraryImagePreview';
import { useState } from 'react';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import LibraryThumbnail from './LibraryThumbnail';
import DocumentPreview from './DocumentPreview';
import type { LibraryFile } from './types';
function OriginalMedia({ file }: { file: LibraryFile }) {
  const media = useFileURL(`/api/uploads/${file.id}`);
  return media.error ? (
    <p role="status">{media.error}</p>
  ) : file.mime.startsWith('video/') ? (
    <video
      className="library-original"
      controls
      playsInline
      preload="metadata"
      src={media.url}
      aria-label={file.name}
    />
  ) : file.mime.startsWith('image/') ? (
    <img className="library-original" src={media.url} alt={file.name} />
  ) : (
    <audio controls preload="none" src={media.url} aria-label={file.name} />
  );
}
export default function LibraryPreview({
  file,
  fullPage = false,
}: {
  file: LibraryFile;
  fullPage?: boolean;
}) {
  const [original, setOriginal] = useState(fullPage);
  const [read, setRead] = useState(fullPage);
  if (file.mime.startsWith('image/'))
    return (
      <section className="library-image-preview">
        {original ? (
          <LibraryImagePreview file={file} />
        ) : (
          <LibraryThumbnail id={file.id} name={file.name} />
        )}
        {!fullPage && (
          <button className="secondary-button" onClick={() => setOriginal((v) => !v)}>
            {original ? 'Show smaller preview' : 'Load original image'}
          </button>
        )}
      </section>
    );
  if (file.mime.startsWith('audio/') || file.mime.startsWith('video/'))
    return <OriginalMedia file={file} />;
  const supported =
    file.mime === 'application/zip' ||
    file.mime.startsWith('text/') ||
    file.mime === 'application/json' ||
    file.mime.includes('wordprocessingml') ||
    file.mime.includes('spreadsheetml') ||
    file.mime.includes('presentationml');
  return supported ? (
    <section className="library-read-preview">
      {read ? (
        <DocumentPreview id={file.id} name={file.name} />
      ) : (
        <button className="secondary-button" onClick={() => setRead(true)}>
          Read file preview
        </button>
      )}
    </section>
  ) : (
    <p className="field-help">Download this file to view it in its own app.</p>
  );
}
