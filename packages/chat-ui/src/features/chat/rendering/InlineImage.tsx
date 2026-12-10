import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink } from 'lucide-react';
import Modal from '../../../shared/ui/Modal';
import { PrivateImage } from '../../../shared/ui/PrivateMedia';

// --- A-21(b) / G-28 image allowlist (mirrors the desktop gate verbatim) ---

/** The Code image rule, quoted verbatim (A-21b; shared-renderer sync G-28). */
export const IMAGE_ALLOWLIST_RULE =
  'only /api/uploads/<32-hex>(/thumbnail)? or credential-free public HTTPS ≤4096 chars, no IP/localhost/internal hosts';

/** Text shown in place of any image outside the allowlist (A-21b). */
export const IMAGE_PLACEHOLDER_TEXT = '[image omitted — address outside the allowlist]';

export const IMAGE_URL_MAX_CHARS = 4096;
const UPLOAD_PATH_RE = /^\/api\/uploads\/[0-9a-fA-F]{32}(\/thumbnail)?$/;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const INTERNAL_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.intranet',
  '.home',
  '.lan',
  '.corp',
];

export type ImageAllowlistKind = 'upload' | 'public-https' | 'rejected';

export function imageAllowlistVerdict(src: string): {
  allowed: boolean;
  kind: ImageAllowlistKind;
  reason: string;
} {
  if (
    typeof src !== 'string' ||
    src === '' ||
    src !== src.trim() ||
    /[\s\u0000-\u001f\u007f]/.test(src)
  ) {
    return {
      allowed: false,
      kind: 'rejected',
      reason: 'Image address is empty or carries whitespace/control characters.',
    };
  }
  if (UPLOAD_PATH_RE.test(src)) return { allowed: true, kind: 'upload', reason: '' };
  if (src.startsWith('/api/uploads/')) {
    return {
      allowed: false,
      kind: 'rejected',
      reason:
        'Upload address is not /api/uploads/<32-hex>(/thumbnail)? — ' + IMAGE_ALLOWLIST_RULE + '.',
    };
  }
  if (src.length > IMAGE_URL_MAX_CHARS) {
    return {
      allowed: false,
      kind: 'rejected',
      reason: `Public HTTPS image address exceeds ${IMAGE_URL_MAX_CHARS} chars.`,
    };
  }
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return {
      allowed: false,
      kind: 'rejected',
      reason:
        'Image address is not an absolute public HTTPS URL or an upload path — ' +
        IMAGE_ALLOWLIST_RULE +
        '.',
    };
  }
  if (url.protocol !== 'https:') {
    return {
      allowed: false,
      kind: 'rejected',
      reason: 'Only credential-free public HTTPS images are allowed (or an upload path).',
    };
  }
  if (url.username !== '' || url.password !== '') {
    return {
      allowed: false,
      kind: 'rejected',
      reason: 'Credential-carrying image URLs are rejected.',
    };
  }
  const host = url.hostname.toLowerCase();
  if (IPV4_RE.test(host) || host.includes(':')) {
    return { allowed: false, kind: 'rejected', reason: 'IP-literal image hosts are rejected.' };
  }
  if (
    host === 'localhost' ||
    INTERNAL_SUFFIXES.some((s) => host.endsWith(s)) ||
    !host.includes('.')
  ) {
    return {
      allowed: false,
      kind: 'rejected',
      reason: 'Localhost/internal image hosts are rejected.',
    };
  }
  return { allowed: true, kind: 'public-https', reason: '' };
}

export function isAllowedImageSrc(src: string): boolean {
  return imageAllowlistVerdict(src).allowed;
}

/**
 * Renderable URL for a markdown image, or undefined when the A-21(b)
 * gate rejects it (the caller then shows the placeholder text).
 * Kept for existing callers; upload paths return verbatim, public
 * HTTPS URLs return their normalised href.
 */
export function safeChatImageURL(raw: string | undefined): string | undefined {
  if (!raw) return;
  const verdict = imageAllowlistVerdict(raw);
  if (!verdict.allowed) return;
  return verdict.kind === 'upload' ? raw : new URL(raw).href;
}

export default function InlineImage({ src, alt }: { src?: string; alt?: string }) {
  const url = safeChatImageURL(src);
  const [failed, setFailed] = useState(''),
    [opened, setOpened] = useState(false);
  if (!url)
    return (
      <span className="image-placeholder">
        {IMAGE_PLACEHOLDER_TEXT}
        {!!alt && <span className="sr-only">: {alt}</span>}
      </span>
    );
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
