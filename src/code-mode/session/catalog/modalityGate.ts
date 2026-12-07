// The ONE pure modality decision (session spec D6, X-09): this module
// is the only function that decides whether attachments may be sent to
// the effective model. Multimodal's ModalityGate.ts is presentation
// only and owns no second decision. Wired at attach, retry, switch,
// heal, profile, resume and send against the effective model —
// re-gated at send/retry/switch/resume via `reGateAttachments`.
// Tri-state honesty: unknown model = text-only (fail-closed); absent
// modality data = unknown = block-and-ask. Never a silent strip:
// unsupported media is refused with §D2a wording + remedy, or routed
// through an explicit `convert` outcome carrying derived-text
// provenance (T1-3/T1-4). Model capability is never inferred from
// model-id substrings (T1-1).
import type { CodingModel, Modality } from '../../bridge/shapes/catalog.ts';
import {
  estimatePdfTokens,
  estimateUnknownMediaTokens,
} from '../window/limits.ts';

export const MODALITY_REFUSAL_IMAGE =
  'Choose an image-capable model before attaching an image.';
export const MODALITY_REFUSAL_PDF =
  'Choose a PDF-capable model before attaching a PDF.';
export const MODALITY_REFUSAL_AUDIO =
  'Choose an audio-capable model before attaching audio.';
export const MODALITY_REFUSAL_VIDEO =
  'Choose a video-capable model before attaching a video.';

/** The seven gate occasions (spec D6), exactly. */
export const MODALITY_GATE_OCCASIONS = [
  'attach', 'retry', 'switch', 'heal', 'profile', 'resume', 'send',
] as const;
export type ModalityGateOccasion = (typeof MODALITY_GATE_OCCASIONS)[number];

export interface GateAttachment {
  /** Explicit kind wins; otherwise derived from `mime` only (never name). */
  kind?: Modality | 'file';
  mime?: string;
  name?: string;
  pages?: number;
  bytes?: number;
  width?: number;
  height?: number;
  uploadId?: string;
  detail?: string;
  derivedText?: {
    filename: string;
    method: string;
    truncated?: boolean;
  };
}

export interface ConvertInstruction {
  index: number;
  kind: 'pdf';
  method: 'extracted';
  reason: string;
}

export interface ModalityBlockReason {
  index: number;
  kind: string;
  reason: string;
}

/** Spec verdict shape: `{ok} | {blocked, reasons} | {convert[]}`. */
export type ModalityVerdict =
  | { outcome: 'ok'; attachments: GateAttachment[] }
  | { outcome: 'blocked'; reasons: ModalityBlockReason[] }
  | { outcome: 'convert'; convert: ConvertInstruction[]; attachments: GateAttachment[] };

const REFUSALS: Record<string, string> = {
  image: MODALITY_REFUSAL_IMAGE,
  pdf: MODALITY_REFUSAL_PDF,
  audio: MODALITY_REFUSAL_AUDIO,
  video: MODALITY_REFUSAL_VIDEO,
};

export function attachmentKind(att: GateAttachment): Modality | 'file' {
  if (att.kind !== undefined) return att.kind;
  const mime = att.mime?.toLowerCase();
  if (mime?.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime?.startsWith('audio/')) return 'audio';
  if (mime?.startsWith('video/')) return 'video';
  return 'file';
}

function refusalFor(kind: string): string {
  return (
    REFUSALS[kind] ??
    'Choose a model that supports this attachment before sending it.'
  );
}

/**
 * Pure attach resolver (MC-2/T1-1/T1-2). `model` is the effective
 * model; undefined = unknown model = text-only fail-closed.
 */
export function canAcceptAttachments(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
): ModalityVerdict {
  const reasons: ModalityBlockReason[] = [];
  const convert: ConvertInstruction[] = [];
  let imageCount = 0;
  attachments.forEach((att, index) => {
    const kind = attachmentKind(att);
    if (kind === 'text' || kind === 'file') return;
    if (kind === 'image') imageCount += 1;
    if (model === undefined || model === null) {
      reasons.push({
        index, kind,
        reason: 'No model is selected yet. Choose a model before attaching media.',
      });
      return;
    }
    const modalities = model.inputModalities;
    if (modalities === undefined) {
      // Absent modality data = unknown = block-and-ask (set4-07),
      // except an explicit extract-only PDF posture, which converts.
      if (kind === 'pdf' && model.pdfHandling === 'extract-only') {
        convert.push({ index, kind: 'pdf', method: 'extracted', reason: 'extract-only-pdf' });
        return;
      }
      if (kind === 'pdf' && model.pdfHandling === 'native') return;
      reasons.push({
        index, kind,
        reason: 'This model’s media support is unknown. Choose a model with stated media support before attaching it.',
      });
      return;
    }
    const supported =
      modalities.includes(kind) ||
      (kind === 'pdf' && model.pdfHandling === 'native');
    if (!supported) {
      if (kind === 'pdf' && model.pdfHandling === 'extract-only') {
        convert.push({ index, kind: 'pdf', method: 'extracted', reason: 'extract-only-pdf' });
        return;
      }
      reasons.push({ index, kind, reason: refusalFor(kind) });
      return;
    }
    // Supported: enforce stated limits (fail-closed, never stripped).
    if (kind === 'pdf') {
      const maxPages = model.limits?.maxPdfPages;
      if (maxPages !== undefined && att.pages !== undefined && att.pages > maxPages) {
        reasons.push({
          index, kind,
          reason: `This PDF has ${att.pages} pages; the selected model accepts at most ${maxPages}. Split the PDF or choose another model.`,
        });
      }
    }
  });
  const maxImages = model?.limits?.maxImagesPerRequest;
  if (maxImages !== undefined && imageCount > maxImages) {
    reasons.push({
      index: -1, kind: 'image',
      reason: `Too many images: ${imageCount} attached, this model accepts at most ${maxImages} per request. Remove some images.`,
    });
  }
  if (reasons.length > 0) return { outcome: 'blocked', reasons };
  if (convert.length > 0) {
    return { outcome: 'convert', convert, attachments: [...attachments] };
  }
  return { outcome: 'ok', attachments: [...attachments] };
}

/** Re-gate at retry/switch/heal/profile/resume/send: same one decision. */
export function reGateAttachments(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
  _occasion: ModalityGateOccasion,
): ModalityVerdict {
  return canAcceptAttachments(model, attachments);
}

export interface AttachmentTokenEstimate {
  tokens: number;
  /** 'catalog' = descriptor-stated; 'estimate' = flagged bytes-only estimate. */
  basis: 'catalog' | 'estimate' | 'unknown';
}

/**
 * Media token estimate (MC-3/I2-3 contract half). Catalog descriptors
 * win; unknown formulas fall back to the flagged ceil(bytes/4) rule;
 * PDF native without a formula uses the 2,000 tokens/page estimate.
 */
export function estimateAttachmentTokens(
  model: CodingModel | undefined | null,
  att: GateAttachment,
): AttachmentTokenEstimate {
  const kind = attachmentKind(att);
  if (kind === 'pdf') {
    if (model?.pdfHandling === 'extract-only' || att.derivedText !== undefined) {
      const derivedBytes = att.bytes ?? 0;
      return { tokens: estimateUnknownMediaTokens(derivedBytes), basis: 'estimate' };
    }
    const pages = att.pages ?? 0;
    if (model?.pdfHandling === undefined && model?.inputModalities === undefined) {
      return { tokens: estimateUnknownMediaTokens(att.bytes ?? 0), basis: 'estimate' };
    }
    return {
      tokens: estimatePdfTokens({ mode: 'native', pages }),
      basis: 'estimate',
    };
  }
  if (kind === 'image' && model?.imageTokens !== undefined) {
    const desc = model.imageTokens;
    if (desc.maxTokensPerImage !== undefined) {
      return { tokens: desc.maxTokensPerImage, basis: 'catalog' };
    }
    if (desc.mode === 'fixed' && desc.tokensPerTile !== undefined) {
      return { tokens: desc.tokensPerTile, basis: 'catalog' };
    }
  }
  if (att.bytes !== undefined) {
    return { tokens: estimateUnknownMediaTokens(att.bytes), basis: 'estimate' };
  }
  return { tokens: 0, basis: 'unknown' };
}

export function estimateAttachmentsTokens(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
): { total: number; perAttachment: AttachmentTokenEstimate[] } {
  const perAttachment = attachments.map((att) => estimateAttachmentTokens(model, att));
  return {
    total: perAttachment.reduce((sum, est) => sum + est.tokens, 0),
    perAttachment,
  };
}

/** Stable descriptor hashed into the S2-4 header snapshot. */
export function modalityHashInput(model: CodingModel): string {
  return JSON.stringify({
    inputModalities: model.inputModalities ?? null,
    outputModalities: model.outputModalities ?? null,
    pdfHandling: model.pdfHandling ?? null,
    tools: model.tools ?? null,
    limits: model.limits ?? null,
    imageTokensMode: model.imageTokens?.mode ?? null,
  });
}

/**
 * Send-order guard (G-69): image parts are admitted only in
 * user/system/tool roles — an assistant-role image is refused at
 * build time, never sent. Returns a refusal string or null.
 */
export function attachmentRoleError(
  role: string,
  attachments: readonly GateAttachment[],
): string | null {
  if (role === 'assistant' && attachments.some((a) => attachmentKind(a) === 'image')) {
    return 'Images cannot be sent in an assistant turn; move the image to a user turn.';
  }
  return null;
}
