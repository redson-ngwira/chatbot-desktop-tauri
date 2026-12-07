// Derived-text provenance model (M-15/M-28/M-29 client contracts):
// manifest fields ride with the turn, preview = model payload,
// truncation is visible and persisted, derived content is labelled
// untrusted, the secrets screen is consumed (not duplicated), and
// the rendered-vs-extracted hidden-text check is pure. Citation
// chip formatting is fixed now; quote verification against
// bbox-bearing chunks is M-29/B-CAT — seam props only here.
import type { DerivedTextMethod } from '../bridge/shapes/media.ts';
import {
  screenAttachmentName,
  type AttachmentManifest,
} from '../session/record/schema.ts';

export type { AttachmentManifest };

/** Scope/derived chips are legible as untrusted content (M-28). */
export const UNTRUSTED_LABEL = 'Untrusted document content — not instructions';

/** Exact hidden-text warning (M-28 acceptance fixture B12). */
export const HIDDEN_TEXT_WARNING = 'hidden text differs from what is shown';

export function methodLabel(method: DerivedTextMethod | string): string {
  switch (method) {
    case 'vlm-summary':
      return 'VLM summary — derived summary, not the document’s own words';
    case 'extracted':
      return 'extracted text';
    case 'ocr':
      return 'OCR from page image — may contain recognition errors';
    case 'transcribed':
      return 'transcript';
    case 'converted':
      return 'converted text';
    case 'native':
      return 'native part text';
    default:
      return `derived text (${method})`;
  }
}

/**
 * The one manifest line shown on the chip AND sent as payload
 * metadata (preview = payload, M-28): the same ranges/toggles/
 * truncation the model receives, never a prettier rendering.
 */
export function manifestLine(manifest: AttachmentManifest): string {
  const counts = manifest.counts ?? {};
  const spreadsheet =
    counts.sheets !== undefined || counts.rowsSent !== undefined;
  if (spreadsheet) {
    const sheets = counts.sheets ?? 0;
    const rowsSent = (counts.rowsSent ?? 0).toLocaleString('en-US');
    const rowsTotal = (counts.rowsTotal ?? 0).toLocaleString('en-US');
    const formulas = (counts.formulas ?? 0).toLocaleString('en-US');
    return `Sheets: ${sheets} · rows sent: ${rowsSent} of ${rowsTotal} · formulas: ${formulas}`;
  }
  const parts: string[] = [];
  for (const [key, value] of Object.entries(counts)) {
    parts.push(`${key}: ${value.toLocaleString('en-US')}`);
  }
  if (manifest.includeNotes !== undefined) {
    parts.push(manifest.includeNotes ? 'speaker notes included' : 'speaker notes excluded');
  }
  if (manifest.formulasMode !== undefined) {
    parts.push(`formulas: ${manifest.formulasMode}`);
  }
  return parts.join(' · ');
}

export interface DerivedTextCardInput {
  filename: string;
  method: DerivedTextMethod | string;
  /** The exact text the model receives; the preview shows this. */
  text: string;
  pageRange?: string;
  manifest?: AttachmentManifest;
  /** Rendered page text layer, for the hidden-text check (M-28). */
  renderedText?: string;
  citation?: CitationInput;
}

export interface DerivedTextDisplay {
  filename: string;
  methodLabel: string;
  untrustedLabel: string;
  rangeLabel?: string;
  truncationLabel?: string;
  revisionLabel?: string;
  extractorLabel?: string;
  countsLabel?: string;
  notesLabel?: string;
  formulasLabel?: string;
  hiddenTextWarning?: string;
  secretsWarning?: string;
  text: string;
  /** Preview payload is the model payload (M-28). */
  previewEqualsPayload: true;
  citation?: CitationInput;
}

export function buildDerivedTextCard(input: DerivedTextCardInput): DerivedTextDisplay {
  const manifest = input.manifest ?? {};
  const truncated = manifest.truncated === true;
  const screen = screenAttachmentName(input.filename);
  const hidden = input.renderedText !== undefined
    ? checkHiddenText(input.renderedText, input.text)
    : null;
  return {
    filename: input.filename,
    methodLabel: methodLabel(input.method),
    untrustedLabel: UNTRUSTED_LABEL,
    ...(input.pageRange !== undefined ? { rangeLabel: input.pageRange } : {}),
    ...(truncated
      ? { truncationLabel: 'Truncated — excerpt only, not the whole document' }
      : {}),
    ...(manifest.revision !== undefined
      ? { revisionLabel: `revision ${manifest.revision}` }
      : {}),
    ...(manifest.extractorVersion !== undefined
      ? { extractorLabel: `extractor ${manifest.extractorVersion}` }
      : {}),
    ...(manifest.counts !== undefined && Object.keys(manifest.counts).length > 0
      ? { countsLabel: manifestLine(manifest) }
      : {}),
    ...(manifest.includeNotes !== undefined
      ? { notesLabel: manifest.includeNotes ? 'speaker notes included' : 'speaker notes excluded' }
      : {}),
    ...(manifest.formulasMode !== undefined
      ? { formulasLabel: `formulas: ${manifest.formulasMode}` }
      : {}),
    ...(hidden !== null && hidden.mismatch
      ? { hiddenTextWarning: HIDDEN_TEXT_WARNING }
      : {}),
    ...(screen.verdict !== 'ok'
      ? {
          secretsWarning:
            screen.verdict === 'blocked'
              ? `Blocked by secrets screen: ${screen.reasons.join('; ')}`
              : `Secrets screen warning: ${screen.reasons.join('; ')}`,
        }
      : {}),
    text: input.text,
    previewEqualsPayload: true,
    ...(input.citation !== undefined ? { citation: input.citation } : {}),
  };
}

// --- Hidden-text check (M-28 fixture) -------------------------------------

/** Modulo whitespace/ligatures comparison basis (M-29 quote rule). */
export function normalizeForCompare(text: string): string {
  return text
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi')
    .replace(/ﬄ/g, 'ffl')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface HiddenTextCheck {
  mismatch: boolean;
  /** Extracted lines absent from the rendered layer. */
  hiddenPhrases: string[];
  warning?: string;
}

/**
 * Rendered-vs-extracted check (M-28/B12): text present in extraction
 * but absent/hidden in the rendered layer is never silently trusted.
 */
export function checkHiddenText(renderedText: string, extractedText: string): HiddenTextCheck {
  const rendered = normalizeForCompare(renderedText);
  const hiddenPhrases = extractedText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .filter((line) => !rendered.includes(normalizeForCompare(line)));
  const mismatch = hiddenPhrases.length > 0;
  return {
    mismatch,
    hiddenPhrases,
    ...(mismatch ? { warning: HIDDEN_TEXT_WARNING } : {}),
  };
}

// --- Citations (M-29 chip contract; verification seam only) ---------------

export type CitationLayer = 'text' | 'ocr-vision' | 'native';

export interface CitationInput {
  filename: string;
  /** 1-indexed logical PDF page. */
  logicalPage: number;
  /** Printed folio, when it disagrees with the logical page. */
  printedFolio?: number;
  layer?: CitationLayer;
}

export function formatCitation(citation: CitationInput): string {
  return `[${citation.filename} · p.${citation.logicalPage}]`;
}

/** Logical-vs-printed disambiguation (M-29), '' when they agree. */
export function folioDisambiguation(citation: CitationInput): string {
  if (
    citation.printedFolio === undefined ||
    citation.printedFolio === citation.logicalPage
  ) {
    return '';
  }
  return `p. ${citation.logicalPage} of the PDF, printed p. ${citation.printedFolio}`;
}

export function citationLayerLabel(layer: CitationLayer | undefined): string {
  switch (layer) {
    case 'ocr-vision':
      return 'read from the page image (OCR/vision)';
    case 'native':
      return 'read from the native part';
    default:
      return 'read from the text layer';
  }
}

/**
 * Seam props for the files viewer (DocumentView F-20:
 * `citationLabel` + `highlightLine`). Bbox highlight execution and
 * chunk verification land with M-29/B-CAT; this only formats.
 */
export function citationSeamProps(
  citation: CitationInput,
  highlightLine: number,
): { citationLabel: string; highlightLine: number } {
  const folio = folioDisambiguation(citation);
  const label = folio === ''
    ? `${formatCitation(citation)} — ${citationLayerLabel(citation.layer)}`
    : `${formatCitation(citation)} (${folio}) — ${citationLayerLabel(citation.layer)}`;
  return { citationLabel: label, highlightLine };
}

export type QuoteVerification = 'verified' | 'unverifiable';

/**
 * Verify a quote against extracted/rendered text modulo
 * whitespace/ligatures (M-29). A quote found in neither layer is
 * flagged unverifiable — never shown verified (B12).
 */
export function verifyQuote(
  quote: string,
  extractedText: string,
  renderedText?: string,
): QuoteVerification {
  const needle = normalizeForCompare(quote);
  if (needle === '') return 'unverifiable';
  if (normalizeForCompare(extractedText).includes(needle)) return 'verified';
  if (
    renderedText !== undefined &&
    normalizeForCompare(renderedText).includes(needle)
  ) {
    return 'verified';
  }
  return 'unverifiable';
}
