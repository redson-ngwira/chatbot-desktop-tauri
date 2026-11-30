import { lazy, Suspense, useEffect, useState } from 'react';
import { Check, Copy, Download, Expand, ImageOff, RotateCcw } from 'lucide-react';
import { isNativeClient } from '../../../shared/lib/client';
import DownloadLink from '../../../shared/ui/DownloadLink';
import { useFileURL } from '../../../shared/ui/PrivateMedia';
import type { Attachment, ImageGeneration, Message } from '../../../shared/types';
import ImagePlaceholder from './ImagePlaceholder';
import { copyPrivateImage } from './image-actions';
import './image-generation.css';
const ImageViewer = lazy(() => import('../../../shared/ui/ImageViewer'));

export default function GeneratedImages({
  files,
  message,
  onRetry,
  disabled,
}: {
  files: Attachment[];
  message: Message;
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const generation = message.meta?.imageGeneration;
  const active =
    message.status === 'streaming' &&
    (generation || message.meta?.mode === 'image' || message.meta?.toolName === 'create_image');
  const interrupted = !!generation && (message.status === 'stopped' || message.status === 'error');
  if (!files.length && !active && !interrupted) return null;
  return (
    <div className="generated-image-response">
      {!files.length && (active || interrupted) && (
        <ImagePlaceholder
          generation={generation}
          status={message.status}
          onRetry={onRetry}
          disabled={disabled}
        />
      )}
      {files.map((file) => (
        <GeneratedImage key={file.id || file.name} file={file} generation={generation} />
      ))}
    </div>
  );
}

function GeneratedImage({
  file,
  generation,
}: {
  file: Attachment;
  generation?: ImageGeneration | null;
}) {
  const path = `/api/uploads/${file.id}`;
  const [attempt, setAttempt] = useState(0);
  const media = useFileURL(attempt ? `${path}?reload=${attempt}` : path);
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [size, setSize] = useState({
    width: generation?.width || 0,
    height: generation?.height || 0,
  });
  const ratio = size.width && size.height ? size.width / size.height : 1;
  const width = Math.min(480, 560 * ratio);
  const alt = generation?.prompt
    ? `Generated image: ${generation.prompt.slice(0, 240)}`
    : 'Generated image';
  const [canCopy, setCanCopy] = useState(false);
  const webLayout = !isNativeClient();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  useEffect(
    () => setCanCopy(!!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'),
    [],
  );
  async function copy() {
    setCopying(true);
    setError('');
    try {
      await copyPrivateImage(path);
      setCopied(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCopying(false);
    }
  }
  return (
    <figure
      className={`generated-image ${webLayout ? 'generated-image-web' : ''}`}
      style={{ width: `min(100%, ${width}px)` }}
    >
      <div
        className={`generated-image-frame ${loaded ? 'is-loaded' : 'is-loading'}`}
        style={{ aspectRatio: ratio }}
      >
        {failed || media.error ? (
          <div className="generated-image-unavailable" role="status">
            <ImageOff size={24} />
            <p>The image could not be loaded.</p>
            <button
              type="button"
              className="image-retry"
              onClick={() => {
                setFailed(false);
                setLoaded(false);
                setAttempt((n) => n + 1);
              }}
            >
              <RotateCcw size={15} />
              Reload image
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="generated-image-open"
            disabled={!loaded}
            onClick={() => setOpened(true)}
            aria-label="Open image viewer"
          >
            <img
              key={attempt}
              src={media.url}
              alt={alt}
              loading="lazy"
              decoding="async"
              onLoad={(event) => {
                const image = event.currentTarget;
                setSize({ width: image.naturalWidth, height: image.naturalHeight });
                setLoaded(true);
              }}
              onError={() => setFailed(true)}
            />
            {!loaded && (
              <span className="generated-image-loading" role="status">
                Loading image…
              </span>
            )}
          </button>
        )}
        {loaded && !failed && !webLayout && (
          <div className="generated-image-toolbar" role="group" aria-label="Image actions">
            {canCopy && (
              <button
                type="button"
                onClick={() => void copy()}
                disabled={copying}
                aria-label={copied ? 'Image copied' : 'Copy image'}
                title={copied ? 'Image copied' : 'Copy image'}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}
              </button>
            )}
            <DownloadLink
              href={path}
              download={file.name}
              aria-label="Download image"
              title="Download image"
            >
              <Download size={18} />
            </DownloadLink>
            <button
              type="button"
              onClick={() => setOpened(true)}
              aria-label="Expand image"
              title="Expand image"
            >
              <Expand size={17} />
            </button>
          </div>
        )}
      </div>
      {webLayout && loaded && !failed && !media.error && (
        <div className="generated-image-controls" role="group" aria-label="Image actions">
          <DownloadLink href={path} download={file.name}>
            <Download size={15} aria-hidden="true" />
            Download
          </DownloadLink>
          {canCopy && (
            <button type="button" onClick={() => void copy()} disabled={copying}>
              {copied ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy image'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpened(true)}
            aria-label="Expand image"
            title="Expand image"
          >
            <Expand size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      {error && (
        <p className="generated-image-action-error" role="alert">
          {error}
        </p>
      )}
      {!webLayout && generation?.durationMs ? (
        <figcaption className="generated-image-caption">
          Created in {Math.max(1, Math.round(generation.durationMs / 1000))}s
        </figcaption>
      ) : null}
      {opened && media.url && (
        <Suspense fallback={<span role="status">Opening image…</span>}>
          <ImageViewer
            file={file}
            src={media.url}
            generation={generation}
            width={size.width}
            height={size.height}
            close={() => setOpened(false)}
          />
        </Suspense>
      )}
    </figure>
  );
}
