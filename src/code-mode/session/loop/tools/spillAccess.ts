// Spill consumption (session C6-8 consumer half, PLAN F22-T1):
// resolve prune markers (`[truncated: N bytes omitted; source X]`,
// format unchanged since F4) to spill locators, read whole content
// back through the B-U4 bridge port, and expose the
// conversation-visible content seam. Reads are exempt from
// re-spilling (`exemptFromRespill`); spilled bytes count in the
// C6-7 ledger (`spillLedgerDelta`). The conversation UI consumer
// mounts this model's `text` — conversation files are not owned
// here, so this module delivers the session/bridge halves only.
import { codeReadSpill } from '../../../bridge/ports/spill.ts';
import type { SpillReadResult } from '../../../bridge/shapes/media.ts';
import { utf8Bytes } from '../../window/measure.ts';

export type SpillReadFn = (locator: string) => Promise<SpillReadResult>;

/** Prune marker shape (window/prune.ts `clipToCap`), locator captured. */
const SPILL_MARKER_RE = /\[truncated: (\d+) bytes omitted; source ([^\]]+)\]/;

/** First spill locator named in a (possibly clipped) tool result. */
export function spillLocatorInText(text: string): string | null {
  const match = SPILL_MARKER_RE.exec(text);
  return match !== null && match[2] !== '' ? match[2] : null;
}

/** All distinct locators named in a text, in first-seen order. */
export function spillLocatorsInText(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/\[truncated: \d+ bytes omitted; source ([^\]]+)\]/g)) {
    const locator = match[1] ?? '';
    if (locator !== '' && !seen.has(locator)) {
      seen.add(locator);
      out.push(locator);
    }
  }
  return out;
}

export interface SpillBinding {
  locator: string;
  /** Omitted-byte count from the marker, when present. */
  omittedBytes?: number;
}

/** Bind marker(s) in a turn's content to their spill locators. */
export function spillBindingsInText(text: string): SpillBinding[] {
  const out: SpillBinding[] = [];
  for (const match of text.matchAll(/\[truncated: (\d+) bytes omitted; source ([^\]]+)\]/g)) {
    const locator = match[2] ?? '';
    if (locator !== '') out.push({ locator, omittedBytes: Number(match[1]) });
  }
  return out;
}

/**
 * Re-spill exemption (C6-8): content read back from the spill store
 * must never be re-spilled (read->spill->read loop). Callers tag
 * read results with `fromSpillRead` / pass the originating locator.
 */
export function exemptFromRespill(
  text: string,
  opts: { fromSpillRead?: boolean; locator?: string } = {},
): boolean {
  if (opts.fromSpillRead === true) return true;
  if (opts.locator !== undefined && spillLocatorInText(text) === opts.locator) return true;
  return false;
}

/** C6-7 ledger delta for spilled bytes (preview bytes stay priced). */
export function spillLedgerDelta(spilledBytes: number): {
  wireBytesIn: number;
  buckets: Record<string, number>;
} {
  const bytes = Math.max(0, Math.floor(spilledBytes));
  return { wireBytesIn: 0, buckets: bytes > 0 ? { spillBytes: bytes } : {} };
}

/** Conversation-visible spill content model (seam for the UI half). */
export interface SpillContentView {
  locator: string;
  /** Whole retrieved text (the exact model payload on re-send). */
  text: string;
  bytes: number;
  /** UTF-8 bytes actually handed to the conversation layer. */
  textBytes: number;
  label: string;
}

export function spillContentLabel(locator: string, bytes: number): string {
  return `Stored tool result (${bytes.toLocaleString('en-US')} bytes) — retrieve again any time; reading it again never re-stores it.`;
}

/**
 * Read one spill locator whole via the B-U4 port (injectable in
 * tests; defaults to the bridge wrapper). Failure propagates as the
 * host's named error — callers degrade to marker-only display.
 */
export async function readSpillContent(
  locator: string,
  read: SpillReadFn = (loc) => codeReadSpill(loc),
): Promise<SpillContentView> {
  const result = await read(locator);
  return {
    locator: result.locator,
    text: result.text,
    bytes: result.bytes,
    textBytes: utf8Bytes(result.text),
    label: spillContentLabel(result.locator, result.bytes),
  };
}

/** Resolve the first locator in a clipped result and read it whole. */
export async function readSpillForText(
  text: string,
  read?: SpillReadFn,
): Promise<SpillContentView | null> {
  const locator = spillLocatorInText(text);
  if (locator === null) return null;
  return read === undefined ? readSpillContent(locator) : readSpillContent(locator, read);
}
