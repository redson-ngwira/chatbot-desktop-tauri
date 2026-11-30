import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink } from 'lucide-react';
import Modal from '../../../shared/ui/Modal';
import { PrivateImage } from '../../../shared/ui/PrivateMedia';

export function safeChatImageURL(raw: string | undefined): string | undefined {
  if (!raw || raw.length > 4096) return;
  if (/^\/api\/uploads\/[a-f0-9]{32}(?:\/thumbnail)?$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (url.port && url.port !== '443') ||
      !host.includes('.') ||
      host.includes(':') ||
      /^[\d.]+$/.test(host) ||
      /(?:^|\.)(localhost|local|internal|test|invalid)$/.test(host)
    )
      return;
    return url.href;
  } catch {
    return;
  }
}
export default function InlineImage({ src, alt }: { src?: string; alt?: string }) {
  const url = safeChatImageURL(src);
  const [failed, setFailed] = useState(''),
    [opened, setOpened] = useState(false);
  if (!url) return <span className="image-placeholder">{alt || 'Image unavailable'}</span>;
  const unavailable = failed === url;
  const picture = (large = false) =>
    url.startsWith('/') ? (
      <PrivateImage
        src={url}
        alt={alt || 'Chat image'}
        loading={large ? 'eager' : 'lazy'}
        onError={() => setFailed(url)}
      />
    ) : (
      <img
        src={url}
        alt={alt || 'Chat image'}
        loading={large ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(url)}
      />
    );
  return (
    <span className="inline-chat-image">
      {unavailable ? (
        <a href={url} target="_blank" rel="noopener noreferrer">
          {alt || 'Image unavailable'} · Open image <ExternalLink size={13} />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => setOpened(true)}
          aria-label={`Enlarge image: ${alt || 'Chat image'}`}
        >
          {picture()}
        </button>
      )}
      {alt && !unavailable && <span className="inline-image-caption">{alt}</span>}
      {opened &&
        createPortal(
          <Modal title={alt || 'Image'} wide onClose={() => setOpened(false)}>
            <div className="inline-image-lightbox">
              {picture(true)}
              <a href={url} target="_blank" rel="noopener noreferrer">
                Open original image <ExternalLink size={14} />
              </a>
            </div>
          </Modal>,
          document.body,
        )}
    </span>
  );
}
