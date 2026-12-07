// Pure attachment-tray model (M-06/M-21/M-22): two grammars
// (uploaded bytes vs referenced workspace paths), per-item intake
// states, cancel ≠ remove ≠ dismiss, reorder, "+k hidden" overflow
// and the single shared cap. Presentation lives in AttachTray.tsx.

/**
 * One shared context-file cap (M-21). The value is owned by the
 * session seam (today 4 context paths); this folder and conversation
 * import this single constant instead of hard-coding caps. A folder
 * chip counts as exactly 1 (M-18).
 */
export const MAX_CONTEXT_FILES = 4;

/** Uploaded bytes are sent; referenced paths are excerpted at send. */
export type TrayGrammar = 'upload' | 'referenced' | 'folder';

export type TrayItemState =
  | 'queued'
  | 'reading'
  | 'uploading'
  | 'transcribing'
  | 'ready'
  | 'cancelled'
  | 'failed';

export interface TrayItem {
  id: string;
  name: string;
  grammar: TrayGrammar;
  kind?: string;
  mime?: string;
  state: TrayItemState;
  bytes?: number;
  pages?: number;
  /** Real byte percent 0–100 only; null/absent = indeterminate (M-08). */
  progressPercent?: number | null;
  truncated?: boolean;
  estimateLabel?: string;
  /** Local/upload thumbnail candidate; allowlist-checked at render. */
  thumbnailSrc?: string;
  uploadId?: string;
  url?: string;
  /** Folder expansion counts (M-18): ≤100 listed, totals named. */
  folder?: { listed: number; total: number; excluded: number };
  /** Set by retryItem: retry is re-admission, never a blind resend (M-21). */
  readmissionRequired?: boolean;
}

export function grammarLabel(grammar: TrayGrammar): string {
  switch (grammar) {
    case 'upload':
      return 'upload — sent with message';
    case 'referenced':
      return 'referenced — excerpted at send';
    case 'folder':
      return 'referenced folder — excerpted at send';
  }
}

/** Cancelled/failed tiles persist visually but are not included yet. */
export function isIncluded(item: TrayItem): boolean {
  return item.state !== 'cancelled' && item.state !== 'failed';
}

export function includedCount(items: readonly TrayItem[]): number {
  return items.filter(isIncluded).length;
}

export function remainingSlots(
  items: readonly TrayItem[],
  max: number = MAX_CONTEXT_FILES,
): number {
  return Math.max(0, max - includedCount(items));
}

/** Exhausted-state wording (M-21): e.g. "4 of 4 included". */
export function capLine(
  items: readonly TrayItem[],
  max: number = MAX_CONTEXT_FILES,
): string {
  return `${includedCount(items)} of ${max} included`;
}

/** M-22: send waits while any attachment is still being read in. */
export function isReading(items: readonly TrayItem[]): boolean {
  return items.some(
    (i) =>
      i.state === 'queued' ||
      i.state === 'reading' ||
      i.state === 'uploading' ||
      i.state === 'transcribing',
  );
}

export function hiddenCount(
  items: readonly TrayItem[],
  visibleLimit: number,
): number {
  return Math.max(0, items.length - Math.max(0, visibleLimit));
}

/** Cancel keeps the tile (state change only); it never removes (M-21). */
export function cancelItem(
  items: readonly TrayItem[],
  id: string,
): TrayItem[] {
  return items.map((i) =>
    i.id === id ? { ...i, state: 'cancelled' as const, progressPercent: null } : i,
  );
}

/** Dismiss removes a cancelled tile only; distinct from Remove (M-21). */
export function dismissItem(
  items: readonly TrayItem[],
  id: string,
): TrayItem[] {
  const target = items.find((i) => i.id === id);
  if (target === undefined || target.state !== 'cancelled') return [...items];
  return items.filter((i) => i.id !== id);
}

/** Remove frees the cap immediately (M-06), for any state. */
export function removeItem(
  items: readonly TrayItem[],
  id: string,
): TrayItem[] {
  return items.filter((i) => i.id !== id);
}

/**
 * Retry = re-admission (M-03/M-21): the cancelled tile re-enters as
 * queued and must re-validate against current caps/model before send.
 */
export function retryItem(
  items: readonly TrayItem[],
  id: string,
): TrayItem[] {
  return items.map((i) =>
    i.id === id
      ? { ...i, state: 'queued' as const, readmissionRequired: true }
      : i,
  );
}

/** Reorder (M-21): ends are a no-op; the trigger disables them there. */
export function moveItem(
  items: readonly TrayItem[],
  id: string,
  direction: 'earlier' | 'later',
): TrayItem[] {
  const next = [...items];
  const index = next.findIndex((i) => i.id === id);
  if (index < 0) return next;
  const target = direction === 'earlier' ? index - 1 : index + 1;
  if (target < 0 || target >= next.length) return next;
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

export function canMoveEarlier(
  items: readonly TrayItem[],
  id: string,
): boolean {
  return items.findIndex((i) => i.id === id) > 0;
}

export function canMoveLater(
  items: readonly TrayItem[],
  id: string,
): boolean {
  const index = items.findIndex((i) => i.id === id);
  return index >= 0 && index < items.length - 1;
}
