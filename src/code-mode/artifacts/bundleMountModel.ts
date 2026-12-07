// Pure F22 mount logic for DiffBundleArtifact (A-21c): which stored
// texts may enter the local bundle zip, what the preview panel shows
// for the selected file, preview-tab wiring, and the line-suggest
// passthrough. Derivation stays single-home in bundleModel (X-17) —
// this module only re-reads derived rows + stored texts; it never
// derives a diff and never fabricates file content. The ≤1500-line
// suggest guard stays the renderer's (SourceDocument canSuggest).

import type { BundleZipEntry, SourceSuggestion } from '@workspace/chat-ui';
import type {
  BundleFileDerived, BundleFileKindLabel,
} from './bundleModel.ts';

export type BundleSuggestFn = (suggestion: SourceSuggestion) => void;

// --- Download all (zip) ----------------------------------------------------
// Entries are the stored `after` texts verbatim. Excluded, honestly:
// deleted files (no resulting text), binary/untracked named rows
// (their stored string is not trustworthy bytes), and files whose
// generation is preparing/failed (a placeholder is not an artifact).
export function bundleZipEntries(
  derived: readonly BundleFileDerived[],
): BundleZipEntry[] {
  const entries: BundleZipEntry[] = [];
  for (const d of derived) {
    const file = d.file;
    if (file.after === null || d.isNamedRow) continue;
    if (file.generationState === 'preparing' || file.generationState === 'failed') continue;
    entries.push({ name: file.path, content: file.after });
  }
  return entries;
}

/** Zip eligibility (A-21c): Download all is for >1-file bundles. */
export function downloadAllEligible(entries: readonly BundleZipEntry[]): boolean {
  return entries.length > 1;
}

/** Honest note when the zip cannot carry every row (or cannot be offered). */
export function bundleDownloadNote(
  derived: readonly BundleFileDerived[],
  entries: readonly BundleZipEntry[],
): string | null {
  if (downloadAllEligible(entries)) {
    return entries.length < derived.length
      ? 'Download all bundles only the files with resulting text stored in this bundle; deleted, binary and untracked rows are excluded and remain per-file actions below.'
      : null;
  }
  return derived.length > 1
    ? 'No bundle zip is offered: fewer than two files here have resulting text stored in the bundle payload. The per-file actions below remain the honest actions for these rows.'
    : null;
}

// --- Preview tabs + panel --------------------------------------------------

export interface BundlePreviewTab {
  id: string;
  name: string;
}

/** Tab strip model (controlled FilePreviewTabs: id + name per file). */
export function bundlePreviewTabs(
  derived: readonly BundleFileDerived[],
): BundlePreviewTab[] {
  return derived.map((d) => ({ id: d.file.id, name: d.file.path }));
}

/** Active tab: the host selection when still present, else the first tab. */
export function resolveActivePreviewId(
  tabs: readonly BundlePreviewTab[],
  selectedId?: string,
): string | undefined {
  if (tabs.length === 0) return undefined;
  return tabs.some((t) => t.id === selectedId) ? selectedId : tabs[0]?.id;
}

/**
 * Next tab id for a navigation key (Arrow/Home/End, wrap-around).
 * Mirrors `previewTabNextIndex` in the synced FilePreviewTabs — the
 * strip itself applies that helper on keydown; this host-side twin
 * resolves the would-be active id for controlled wiring/tests.
 */
export function nextPreviewTabId(
  key: string,
  tabs: readonly BundlePreviewTab[],
  activeId?: string,
): string | undefined {
  if (tabs.length === 0) return undefined;
  const index = tabs.findIndex((t) => t.id === activeId);
  const at = (i: number): string | undefined => tabs[i]?.id;
  switch (key) {
    case 'ArrowRight': return index < 0 ? at(0) : at((index + 1) % tabs.length);
    case 'ArrowLeft': return index < 0 ? at(tabs.length - 1) : at((index + tabs.length - 1) % tabs.length);
    case 'Home': return at(0);
    case 'End': return at(tabs.length - 1);
    default: return undefined;
  }
}

export type BundlePreview =
  | { state: 'source'; text: string }
  | { state: 'preparing' }
  | { state: 'failed' }
  | { state: 'inexact' }
  | { state: 'named-row'; kindLabel: BundleFileKindLabel }
  | { state: 'deleted' }
  | { state: 'no-content' };

/**
 * What the preview panel may show for one file. `diffCleared` is the
 * bundle/file inexact verdict (net diff cleared ⇒ no source preview).
 * Order mirrors the per-file row: generation states first, then the
 * cleared-diff exclusion, then named rows, then resulting text.
 */
export function bundlePreviewFor(
  derived: BundleFileDerived,
  diffCleared: boolean,
): BundlePreview {
  const { file, kindLabel, isNamedRow } = derived;
  if (file.generationState === 'preparing') return { state: 'preparing' };
  if (file.generationState === 'failed') return { state: 'failed' };
  if (diffCleared) return { state: 'inexact' };
  if (isNamedRow) return { state: 'named-row', kindLabel };
  if (file.after === null) {
    return kindLabel === 'deleted' ? { state: 'deleted' } : { state: 'no-content' };
  }
  return { state: 'source', text: file.after };
}

export interface BundlePreviewNote {
  text: string;
  tone: 'note' | 'alert' | 'inexact';
}

/** Panel copy for every non-source preview state (null for source). */
export function bundlePreviewNote(preview: BundlePreview): BundlePreviewNote | null {
  switch (preview.state) {
    case 'source': return null;
    case 'preparing': return { tone: 'note', text: 'Preparing a downloadable file…' };
    case 'failed': return { tone: 'alert', text: 'File generation did not finish — this placeholder is not an artifact.' };
    case 'inexact': return { tone: 'inexact', text: 'Inexact — the trustworthy diff for this file is cleared, so no source preview is shown. Its per-file outcome remains listed below.' };
    case 'named-row': return { tone: 'note', text: `${preview.kindLabel === 'binary' ? 'Binary file' : 'Untracked file'} — listed by name and size below; no text preview is faked for it.` };
    case 'deleted': return { tone: 'note', text: 'Deleted file — no resulting content to preview; its pre-delete text is in the diff row below.' };
    case 'no-content': return { tone: 'note', text: 'No resulting text is stored for this file in the bundle payload.' };
  }
}

/**
 * Line-suggest passthrough: the host seam reaches SourceDocument
 * only for a source preview. The ≤1500-line guard is SourceDocument's
 * (canSuggest), never re-implemented here — a long source still
 * passes through and the renderer simply offers no suggest buttons.
 */
export function suggestPassthrough(
  preview: BundlePreview,
  onSuggest?: BundleSuggestFn,
): BundleSuggestFn | undefined {
  return preview.state === 'source' ? onSuggest : undefined;
}
