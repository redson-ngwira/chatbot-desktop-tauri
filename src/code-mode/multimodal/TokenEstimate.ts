// Pre-send token estimates (M-12…M-14, F13-T4): per-attachment and
// total lines, always labelled as estimates with their basis.
// Catalog descriptors win (session `estimateAttachmentTokens`);
// unpublished formulas stay conservative and say so. The cheap PDF
// probe (page count, byte size, chars-per-page sample — local
// computation, never a model call) decides routing visibly.
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import {
  attachmentKind,
  estimateAttachmentTokens,
  type AttachmentTokenEstimate,
  type GateAttachment,
} from '../session/catalog/modalityGate.ts';
import {
  CHUNK_RETRIEVE_ONLY_PAGES,
  CLIENT_DEFAULT_CEILINGS,
  WHOLE_FILE_NATIVE_CONFIRM_PAGES,
  capabilityUnknown,
  checkClientCeilings,
  type CeilingViolation,
} from './ModalityGate.ts';

export { checkClientCeilings, type CeilingViolation };
export { CLIENT_DEFAULT_CEILINGS };

export interface EstimateLine {
  index: number;
  name: string;
  kind: string;
  tokens: number;
  basis: AttachmentTokenEstimate['basis'];
  /** e.g. "≈1,200 tokens · conservative estimate (formula unpublished)". */
  label: string;
  /** Image detail must be an explicit choice, never silent auto-high (M-13). */
  detailWarning?: string;
}

export function basisLabel(estimate: AttachmentTokenEstimate, kind: string): string {
  if (estimate.basis === 'catalog') return 'catalog-stated formula';
  if (estimate.basis === 'unknown') return 'basis unknown — no estimate claimed';
  if (kind === 'pdf') return 'estimate — 2,000 tokens/page (formula unpublished)';
  return 'conservative estimate — ceil(bytes/4) (formula unpublished)';
}

export function estimateLine(
  model: CodingModel | undefined | null,
  att: GateAttachment,
  index: number,
): EstimateLine {
  const kind = attachmentKind(att);
  const estimate = estimateAttachmentTokens(model, att);
  const detailWarning =
    kind === 'image' && (att.detail === undefined || att.detail === '')
      ? 'Choose an image detail before sending — no silent auto-high.'
      : undefined;
  return {
    index,
    name: att.name ?? `attachment ${index + 1}`,
    kind,
    tokens: estimate.tokens,
    basis: estimate.basis,
    label: `≈${estimate.tokens.toLocaleString('en-US')} tokens · ${basisLabel(estimate, kind)}`,
    ...(detailWarning !== undefined ? { detailWarning } : {}),
  };
}

export interface EstimateBatch {
  lines: EstimateLine[];
  total: number;
  /** Violations of the numbered unknown-capability ceilings (M-12). */
  ceilingViolations: CeilingViolation[];
  overBudget: boolean;
  /** Spoken block reason naming the remove remedy (M-14), when over. */
  blockReason?: string;
}

export function estimateBatch(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
  options?: { budgetTokens?: number },
): EstimateBatch {
  const lines = attachments.map((att, i) => estimateLine(model, att, i));
  const total = lines.reduce((sum, line) => sum + line.tokens, 0);
  const ceilingViolations = checkClientCeilings(model, attachments);
  const budget = options?.budgetTokens;
  const overBudget = budget !== undefined && total > budget;
  return {
    lines,
    total,
    ceilingViolations,
    overBudget,
    ...(overBudget
      ? {
          blockReason:
            `Attachments ≈${total.toLocaleString('en-US')} tokens exceed the ` +
            `${budget?.toLocaleString('en-US')} token budget. Remove an attachment to send.`,
        }
      : {}),
  };
}

// --- PDF probe + routing (M-12) -------------------------------------------

/** Local probe facts only; obtaining them costs no model call. */
export interface PdfProbe {
  pages: number;
  bytes: number;
  /** Extracted-chars-per-page sample from pdf.js sampling in the webview. */
  charsPerPageSample?: number;
  chartHeavy?: boolean;
}

export function probeLabel(probe: PdfProbe): string {
  const sample = probe.charsPerPageSample !== undefined
    ? ` · ${Math.round(probe.charsPerPageSample)} chars/page sample`
    : ' · chars/page sample unknown';
  return `${probe.pages} pages · ${probe.bytes.toLocaleString('en-US')} bytes${sample}`;
}

/** Client routing heuristics on the probe sample (revisable constants). */
export const PDF_TEXT_DENSE_CHARS_PER_PAGE = 500;
export const PDF_SPARSE_CHARS_PER_PAGE = 100;

export type PdfRoute =
  | 'extraction-first'
  | 'ocr-vision'
  | 'native-per-page'
  | 'chunk-retrieve';

export interface PdfRouting {
  route: PdfRoute;
  /** Visible routing label (pages × estimate, ranges/chunks). */
  label: string;
  probeLabel: string;
  /** Whole-file native send above ~50 pages needs confirmation (M-12). */
  wholeFileNativeRequiresConfirm: boolean;
  /** "These pages only" is offered instead of the whole file (M-12). */
  offerThesePagesOnly: boolean;
  chunkRetrieveOnly: boolean;
}

/**
 * Probe decides routing (M-12): text-dense → extraction-first;
 * sparse/scanned → OCR/vision; chart-heavy → native/vision per page.
 * Never whole-PDF-native by default; above 300 pages only the chunk
 * index plus retrieved chunks are sent, never the whole document.
 */
export function recommendPdfRouting(probe: PdfProbe): PdfRouting {
  const label = probeLabel(probe);
  const wholeFileNativeRequiresConfirm = probe.pages > WHOLE_FILE_NATIVE_CONFIRM_PAGES;
  const chunkRetrieveOnly = probe.pages > CHUNK_RETRIEVE_ONLY_PAGES;
  let route: PdfRoute;
  let routeLabel: string;
  if (chunkRetrieveOnly) {
    route = 'chunk-retrieve';
    routeLabel = `chunk index + retrieved chunks only (${probe.pages} pages) — never the whole document`;
  } else if (probe.chartHeavy === true) {
    route = 'native-per-page';
    routeLabel = 'native/vision per page (chart-heavy probe)';
  } else if (
    probe.charsPerPageSample !== undefined &&
    probe.charsPerPageSample < PDF_SPARSE_CHARS_PER_PAGE
  ) {
    route = 'ocr-vision';
    routeLabel = 'OCR/vision (sparse/scanned probe)';
  } else {
    route = 'extraction-first';
    routeLabel = 'extraction-first (text-dense probe)';
  }
  const confirmNote = wholeFileNativeRequiresConfirm && !chunkRetrieveOnly
    ? ` · whole-file native send needs confirmation above ${WHOLE_FILE_NATIVE_CONFIRM_PAGES} pages — “these pages only” offered`
    : '';
  return {
    route,
    label: `${routeLabel} · ${label}${confirmNote}`,
    probeLabel: label,
    wholeFileNativeRequiresConfirm,
    offerThesePagesOnly: wholeFileNativeRequiresConfirm,
    chunkRetrieveOnly,
  };
}

/** Unknown-capability predicate re-exported for tray callers. */
export function isUnknownCapability(
  model: CodingModel | undefined | null,
  kind: string,
): boolean {
  return capabilityUnknown(model, kind);
}
