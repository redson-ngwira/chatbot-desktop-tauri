import LibraryImagePreview from './LibraryImagePreview';
import { useState } from 'react';
import MediaPlayer from '../files/MediaPlayer';
import LibraryThumbnail from './LibraryThumbnail';
import DocumentPreview from './DocumentPreview';
import type { LibraryFile } from './types';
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
    return (
      <MediaPlayer
        name={file.name}
        kind={file.mime.startsWith('video/') ? 'video' : 'audio'}
        path={`/api/uploads/${file.id}`}
      />
    );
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
