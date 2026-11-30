import { lazy, Suspense, useState } from 'react';
import { Expand, ImageOff, RotateCcw } from 'lucide-react';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import type { LibraryFile } from './types';
const ImageViewer = lazy(() => import('../../shared/ui/ImageViewer'));
export default function LibraryImagePreview({ file }: { file: LibraryFile }) {
  const [attempt, setAttempt] = useState(0),
    [opened, setOpened] = useState(false),
    [failed, setFailed] = useState(false);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const media = useFileURL(`/api/uploads/${file.id}${attempt ? `?reload=${attempt}` : ''}`);
  return (
    <>
      {failed || media.error ? (
        <div className="library-preview-error" role="status">
          <ImageOff size={24} />
          <p>The image could not be loaded.</p>
          <button
            className="secondary-button"
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            <RotateCcw size={14} />
            Reload image
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="library-original-open"
          aria-label="Open full-size image viewer"
          onClick={() => setOpened(true)}
        >
          <img
            className="library-original"
            src={media.url}
            alt={file.name}
            onLoad={(e) =>
              setDimensions({
                width: e.currentTarget.naturalWidth,
                height: e.currentTarget.naturalHeight,
              })
            }
            onError={() => setFailed(true)}
          />
          <span>
            <Expand size={15} />
            Expand image
          </span>
        </button>
      )}
      {opened && media.url && (
        <Suspense fallback={<span role="status">Opening viewer…</span>}>
          <ImageViewer
            file={file}
            src={media.url}
            width={dimensions.width}
            height={dimensions.height}
            close={() => setOpened(false)}
          />
        </Suspense>
      )}
    </>
  );
}
