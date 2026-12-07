// Pure media + evidence-media models (A-08/A-10/A-20/A-21b): typed
// refs only (never faked from text), the verbatim image allowlist,
// hold-until-turn-end placement, and the decided screenshot/
// recording storage limits. Capture itself is sequenced in F20
// (rust RP-U11); this module owns the card/storage rules only.

export type MediaKind = 'image' | 'video' | 'audio' | 'file';
export type MediaRegime = 'message' | 'workspace' | 'url';

/** Typed media ref (A-08): kind, mime, path or upload id, facts. */
export interface MediaRef {
  kind: MediaKind;
  mime: string;
  name?: string;
  uploadId?: string;
  url?: string;
  path?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  byteSize?: number;
  /** Spill locator for bounded output behind this ref (A-11). */
  spillPath?: string;
  regime?: MediaRegime;
}

/** A-10 stored capture ref (card/storage half; capture is F20/RP-U11). */
export interface EvidenceMediaRef {
  kind: 'screenshot' | 'recording';
  /** Project evidence path or app-data cache path (never a URL). */
  path: string;
  mime?: string;
  width?: number;
  height?: number;
  byteSize?: number;
  durationSec?: number;
  capturedAtMs?: number;
  /** Capture origin/path before redaction display. */
  originPath?: string;
  /** Display path with the query already shown as `?redacted`. */
  redactedPath?: string;
  provenance?: string;
}

// --- A-21(b) image allowlist (verbatim gate) ---------------------------

/** The Code image rule, quoted verbatim (A-21b; shared-renderer sync G-28). */
export const IMAGE_ALLOWLIST_RULE =
  'only /api/uploads/<32-hex>(/thumbnail)? or credential-free public HTTPS ≤4096 chars, no IP/localhost/internal hosts';

/** Text shown in place of any image outside the allowlist (A-21b). */
export const IMAGE_PLACEHOLDER_TEXT = '[image omitted — address outside the allowlist]';

export const IMAGE_URL_MAX_CHARS = 4096;
const UPLOAD_PATH_RE = /^\/api\/uploads\/[0-9a-fA-F]{32}(\/thumbnail)?$/;
const UPLOAD_ID_RE = /^[0-9a-fA-F]{32}$/;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const INTERNAL_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.home', '.lan', '.corp'];

export type ImageAllowlistKind = 'upload' | 'public-https' | 'rejected';

export function imageAllowlistVerdict(src: string): { allowed: boolean; kind: ImageAllowlistKind; reason: string } {
  if (typeof src !== 'string' || src === '' || src !== src.trim() || /[\s\u0000-\u001f\u007f]/.test(src)) {
    return { allowed: false, kind: 'rejected', reason: 'Image address is empty or carries whitespace/control characters.' };
  }
  if (UPLOAD_PATH_RE.test(src)) return { allowed: true, kind: 'upload', reason: '' };
  if (src.startsWith('/api/uploads/')) {
    return { allowed: false, kind: 'rejected', reason: 'Upload address is not /api/uploads/<32-hex>(/thumbnail)? — ' + IMAGE_ALLOWLIST_RULE + '.' };
  }
  if (src.length > IMAGE_URL_MAX_CHARS) {
    return { allowed: false, kind: 'rejected', reason: `Public HTTPS image address exceeds ${IMAGE_URL_MAX_CHARS} chars.` };
  }
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return { allowed: false, kind: 'rejected', reason: 'Image address is not an absolute public HTTPS URL or an upload path — ' + IMAGE_ALLOWLIST_RULE + '.' };
  }
  if (url.protocol !== 'https:') {
    return { allowed: false, kind: 'rejected', reason: 'Only credential-free public HTTPS images are allowed (or an upload path).' };
  }
  if (url.username !== '' || url.password !== '') {
    return { allowed: false, kind: 'rejected', reason: 'Credential-carrying image URLs are rejected.' };
  }
  const host = url.hostname.toLowerCase();
  if (IPV4_RE.test(host) || host.includes(':')) {
    return { allowed: false, kind: 'rejected', reason: 'IP-literal image hosts are rejected.' };
  }
  if (host === 'localhost' || INTERNAL_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes('.')) {
    return { allowed: false, kind: 'rejected', reason: 'Localhost/internal image hosts are rejected.' };
  }
  return { allowed: true, kind: 'public-https', reason: '' };
}

export function isAllowedImageSrc(src: string): boolean {
  return imageAllowlistVerdict(src).allowed;
}

// --- Typed-ref resolution (never faked from text) ----------------------

export interface ResolvedMediaSrc {
  src?: string;
  source: 'upload' | 'url' | 'none';
  /** Spoken reason whenever no renderable src exists. */
  placeholder?: string;
}

/**
 * Renderable src for a typed media ref. A workspace `path` is never
 * turned into a fabricated URL — it opens through the files seam.
 */
export function resolveMediaSrc(media: MediaRef): ResolvedMediaSrc {
  if (media.uploadId !== undefined && media.uploadId !== '') {
    if (UPLOAD_ID_RE.test(media.uploadId)) return { src: `/api/uploads/${media.uploadId}`, source: 'upload' };
    return { source: 'none', placeholder: 'Upload id is not a 32-hex /api/uploads reference, so no image address is rendered.' };
  }
  if (media.url !== undefined && media.url !== '') {
    const verdict = mediaAllowlistGateForMedia(media.url);
    if (verdict.allowed) return { src: media.url, source: 'url' };
    return { source: 'none', placeholder: IMAGE_PLACEHOLDER_TEXT };
  }
  if (media.path !== undefined && media.path !== '') {
    return { source: 'none', placeholder: 'Workspace file — open it through the files seam; no address is fabricated for it.' };
  }
  return { source: 'none', placeholder: 'No typed media reference (upload id, path, or URL) — a media card is never faked from text.' };
}

function mediaAllowlistGateForMedia(url: string) {
  return imageAllowlistVerdict(url);
}

/** True when a ref carries any typed locator at all. */
export function hasTypedMediaRef(media: MediaRef | null | undefined): boolean {
  if (media === null || media === undefined) return false;
  return [media.uploadId, media.path, media.url].some((v) => typeof v === 'string' && v !== '');
}

export function mediaDisplayName(media: MediaRef): string {
  if (media.name !== undefined && media.name !== '') return media.name;
  if (media.path !== undefined && media.path !== '') {
    const base = media.path.slice(Math.max(media.path.lastIndexOf('/'), media.path.lastIndexOf('\\')) + 1);
    return base !== '' ? base : media.path;
  }
  if (media.uploadId !== undefined && media.uploadId !== '') return media.uploadId;
  return 'media';
}

/** A-20 placement: completed images hold until turn end, then land after the answer. */
export type MediaPlacement = 'held-activity' | 'after-answer';

export function mediaPlacement(media: MediaRef, turnEnded: boolean | undefined): MediaPlacement {
  if (media.kind === 'image' && turnEnded === false) return 'held-activity';
  return 'after-answer';
}

/** A-13/A-20 regime wording source for a media ref. */
export function mediaVersionRegime(media: MediaRef): MediaRegime {
  if (media.regime !== undefined) return media.regime;
  if (media.path !== undefined && media.path !== '' && !(media.uploadId || media.url)) return 'workspace';
  if (media.url !== undefined && media.url !== '' && !media.uploadId) return 'url';
  return 'message';
}

// --- A-10 evidence captures (storage rules decided; capture F20) -------

export const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024;
export const SCREENSHOT_MAX_LONG_EDGE = 2560;
export const SCREENSHOT_MAX_PER_TASK = 20;
export const RECORDING_MAX_BYTES = 25 * 1024 * 1024;
export const RECORDING_MAX_SEC = 60;

/** Verbatim redaction note every evidence card states (A-10). */
export const EVIDENCE_REDACTION_NOTE = 'query strings and metadata removed at capture';

export function validateEvidenceMedia(ref: EvidenceMediaRef): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (ref.kind === 'screenshot') {
    if (ref.byteSize !== undefined && ref.byteSize > SCREENSHOT_MAX_BYTES) {
      reasons.push(`Screenshot exceeds the 5 MiB cap (${ref.byteSize} bytes) — refused at capture.`);
    }
    const longEdge = Math.max(ref.width ?? 0, ref.height ?? 0);
    if (longEdge > SCREENSHOT_MAX_LONG_EDGE) {
      reasons.push(`Screenshot long edge ${longEdge} px exceeds the ${SCREENSHOT_MAX_LONG_EDGE} px cap — refused at capture.`);
    }
  } else {
    if (ref.byteSize !== undefined && ref.byteSize > RECORDING_MAX_BYTES) {
      reasons.push(`Recording exceeds the 25 MiB cap (${ref.byteSize} bytes) — refused at capture.`);
    }
    if (ref.durationSec !== undefined && ref.durationSec > RECORDING_MAX_SEC) {
      reasons.push(`Recording is ${ref.durationSec} s, over the ${RECORDING_MAX_SEC} s cap — refused at capture.`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

/** Batch cap: at most 20 screenshots per task (A-10). */
export function validateEvidenceMediaBatch(refs: readonly EvidenceMediaRef[]): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const ref of refs) reasons.push(...validateEvidenceMedia(ref).reasons);
  const shots = refs.filter((r) => r.kind === 'screenshot').length;
  if (shots > SCREENSHOT_MAX_PER_TASK) {
    reasons.push(`${shots} screenshots exceed the ${SCREENSHOT_MAX_PER_TASK} per task cap — refused at capture.`);
  }
  return { ok: reasons.length === 0, reasons };
}

/** Display path: stored redacted path wins; else any query becomes `?redacted`. */
export function evidenceDisplayPath(ref: EvidenceMediaRef): string {
  if (ref.redactedPath !== undefined && ref.redactedPath !== '') return ref.redactedPath;
  const raw = ref.originPath !== undefined && ref.originPath !== '' ? ref.originPath : ref.path;
  const q = raw.indexOf('?');
  return q >= 0 ? `${raw.slice(0, q)}?redacted` : raw;
}

export function formatByteSize(bytes: number | undefined): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return 'size unknown';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
