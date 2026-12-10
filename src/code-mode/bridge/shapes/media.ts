// Media wire types (bridge B-M1…B-M4). One internal image
// representation, encoded at the provider/route edge only; every
// variant (including `detail` and URL references) round-trips
// persistence. Persisted records carry upload-id references only:
// never blob URLs or raw base64 in the persisted shape.

export type DerivedTextMethod =
  | 'native'
  | 'extracted'
  | 'ocr'
  | 'transcribed'
  | 'converted'
  | 'vlm-summary';

export interface TextRange {
  start: number;
  end: number;
}

/** Provenance carried in-band on any derived-text part. */
export interface DerivedTextProvenance {
  filename: string;
  method: DerivedTextMethod;
  byteRange?: TextRange;
  pageRange?: TextRange;
  truncated: boolean;
  costClass?: 'included' | 'metered' | 'unknown';
}

/**
 * The one internal image representation. Exactly one payload carrier
 * is expected at the route edge (base64 bytes, upload id, or URL);
 * the type allows combinations so persistence round-trips every
 * variant the routes produce.
 */
export interface ImagePart {
  mime: string;
  /** Base64 payload when carried inline (edge-only; not persisted). */
  bytes?: string;
  uploadId?: string;
  url?: string;
  width?: number;
  height?: number;
  detail?: string;
}

/**
 * Persistable attachment reference stored on a turn (B-M4): an upload
 * id plus descriptive facts. No payload carrier crosses persistence.
 */
export interface TurnAttachment {
  uploadId: string;
  mime: string;
  width?: number;
  height?: number;
  detail?: string;
  derivedText?: DerivedTextProvenance;
}

/** Wire shape of a tool-returned image, before normalisation. */
export interface ToolReturnedImage {
  type: 'image';
  data: string;
  mimeType: string;
}

/** Typed text alternative for tool images on non-vision routes (B-M2). */
export interface ToolTextAlternative {
  type: 'text';
  text: string;
  /** Mime of the source image this text stands in for, when known. */
  sourceMime?: string;
}

export type ToolMediaPart = ToolReturnedImage | ToolTextAlternative;

/**
 * True when a part can persist as a `TurnAttachment`: an upload id is
 * present and the part does not rely on a blob URL (session-scoped,
 * meaningless after reload). Types alone cannot enforce B-M3's
 * never-silent-strip rule; session transports refuse or substitute a
 * labelled derived-text part instead of dropping media.
 */
/**
 * Spill locator (B-U4, F22; spec home is this file per bridge spec —
 * there is no `shapes/spill.ts` in the manifest). Mints host-side
 * (rust RP-U18 `saveText`); the TS side only carries it. `bytes` is
 * the whole spilled size; `retrievalHint` is the in-band text naming
 * how the content is retrieved again.
 */
export interface SpillLocator {
  locator: string;
  bytes: number;
  retrievalHint: string;
}

/**
 * `code_read_spill` result (assumed field spellings for RP-U18
 * reconciliation: `{locator, text, bytes}` mirroring `FileContent`).
 * Reads are exempt from re-spilling (B-U4 loop guard).
 */
export interface SpillReadResult {
  locator: string;
  text: string;
  bytes: number;
}

export function hasPersistableRef(part: ImagePart): boolean {
  if (part.uploadId === undefined || part.uploadId === '') return false;
  if (part.url !== undefined && part.url.startsWith('blob:')) return false;
  return true;
}
