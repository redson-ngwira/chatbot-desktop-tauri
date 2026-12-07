// Presentation of the ONE pure modality decision (M-01…M-03, X-09):
// session `catalog/modalityGate.ts` decides; this module renders its
// verdict (refusal copy, routing labels, selector action,
// confirm-to-remove list) and owns NO second decision. Unknown is
// constrained; nothing is silently stripped/ignored/substituted.
// Client-default ceilings (M-12/M-13) bound native sends under
// unknown capability (never provider maxima; revisable via P13).
// Spec tension: B1 expects at/under-ceiling unknown sends to proceed,
// but the landed session gate blocks unknown media (except
// native/extract-only PDFs) — presentation never overrides a block;
// ceiling violations are additionally named.
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import {
  attachmentKind,
  canAcceptAttachments,
  reGateAttachments,
  MODALITY_REFUSAL_AUDIO,
  MODALITY_REFUSAL_IMAGE,
  MODALITY_REFUSAL_PDF,
  MODALITY_REFUSAL_VIDEO,
  type GateAttachment,
  type ModalityGateOccasion,
  type ModalityVerdict,
} from '../session/catalog/modalityGate.ts';

export {
  MODALITY_REFUSAL_AUDIO,
  MODALITY_REFUSAL_IMAGE,
  MODALITY_REFUSAL_PDF,
  MODALITY_REFUSAL_VIDEO,
};
export type { GateAttachment, ModalityGateOccasion, ModalityVerdict };

/** Labelled client transport ceilings for unknown-capability sends. */
export const CLIENT_DEFAULT_CEILINGS = {
  pdfMaxPages: 20,
  pdfMaxBytes: 10 * 1024 * 1024,
  imageMaxCount: 8,
  imageMaxBytes: 5 * 1024 * 1024,
} as const;

export const CLIENT_CEILING_LABEL =
  'client-default ceiling (unknown capability) — a client transport limit, not a provider maximum';

/** Whole-file native PDF send confirms above ~50 pages (M-12). */
export const WHOLE_FILE_NATIVE_CONFIRM_PAGES = 50;
/** Above this many pages only the chunk index + retrieved chunks send (M-12/B9). */
export const CHUNK_RETRIEVE_ONLY_PAGES = 300;

// M-11 branch recorded: no client HEIC/GIF conversion ships here, so
// refusal-with-remedy ships ("convert to PNG/JPEG"); B6 checks this
// branch only. Any conversion lands first as a named F22 pipeline.
export const IMAGE_CONVERSION_BRANCH = 'refuse-with-remedy' as const;
export const IMAGE_CONVERT_REMEDY = 'Convert the image to PNG or JPEG, then attach it again.';

// The one source list (M-11) generating picker `accept`, the
// supported-types label, and intake detection. HEIC/HEIF/GIF absent.
export const INTAKE_SUPPORTED_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;

export function intakeAcceptAttribute(): string {
  return INTAKE_SUPPORTED_MIMES.join(',');
}

export type IntakeMimeKind = 'image' | 'pdf' | 'audio' | 'video' | 'unsupported';

export function intakeKindForMime(mime: string | undefined): IntakeMimeKind {
  const m = (mime ?? '').toLowerCase();
  if (m === 'image/heic' || m === 'image/heif' || m === 'image/gif') {
    return 'unsupported';
  }
  if ((INTAKE_SUPPORTED_MIMES as readonly string[]).includes(m)) {
    return m === 'application/pdf' ? 'pdf' : 'image';
  }
  if (m.startsWith('image/')) return 'unsupported';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  return 'unsupported';
}

/** Spoken refusal for a mime the intake list excludes (M-11 remedy). */
export function unsupportedMimeReason(name: string, mime: string | undefined): string {
  const m = (mime ?? '').toLowerCase();
  if (m === 'image/heic' || m === 'image/heif' || m === 'image/gif') {
    return `${name} is ${m.slice(6).toUpperCase()} — ${IMAGE_CONVERT_REMEDY}`;
  }
  return `${name} is unsupported (${mime ?? 'unknown type'}). Attach a PNG, JPEG, WebP image or a PDF instead.`;
}

/** True when the catalog states nothing about this kind (tri-state). */
export function capabilityUnknown(
  model: CodingModel | undefined | null,
  kind: string,
): boolean {
  if (model === undefined || model === null) return true;
  if (model.inputModalities !== undefined) return false;
  // Absent modality list = unknown for ceilings even with a native
  // pdfHandling (session admits it; ceilings still bound it). The one
  // known posture is extract-only (converts; no native ceiling).
  if (kind === 'pdf') return model.pdfHandling !== 'extract-only';
  return true;
}

export interface CeilingViolation {
  index: number;
  kind: string;
  ceiling: keyof typeof CLIENT_DEFAULT_CEILINGS;
  limit: number;
  actual: number;
  reason: string;
}

/**
 * Numbered client-ceiling check for unknown-capability native sends
 * (M-12/M-13). Pure presentation facts; revisable only via P13.
 */
export function checkClientCeilings(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
): CeilingViolation[] {
  const violations: CeilingViolation[] = [];
  const c = CLIENT_DEFAULT_CEILINGS;
  let imageCount = 0;
  attachments.forEach((att, index) => {
    const kind = attachmentKind(att);
    if (!capabilityUnknown(model, kind)) return;
    if (kind === 'image') imageCount += 1;
    if (kind === 'pdf') {
      if (att.pages !== undefined && att.pages > c.pdfMaxPages) {
        violations.push({
          index, kind, ceiling: 'pdfMaxPages', limit: c.pdfMaxPages, actual: att.pages,
          reason: `${att.name ?? 'PDF'} has ${att.pages} pages — over the ${c.pdfMaxPages}-page client-default ceiling for an unknown-capability route. Split the PDF or choose a PDF-capable model.`,
        });
      }
      if (att.bytes !== undefined && att.bytes > c.pdfMaxBytes) {
        violations.push({
          index, kind, ceiling: 'pdfMaxBytes', limit: c.pdfMaxBytes, actual: att.bytes,
          reason: `${att.name ?? 'PDF'} is over the 10 MiB client-default ceiling for an unknown-capability route. Split the PDF or choose a PDF-capable model.`,
        });
      }
    }
    if (kind === 'image') {
      if (att.bytes !== undefined && att.bytes > c.imageMaxBytes) {
        violations.push({
          index, kind, ceiling: 'imageMaxBytes', limit: c.imageMaxBytes, actual: att.bytes,
          reason: `${att.name ?? 'Image'} is over the 5 MiB client-default ceiling for an unknown-capability route. Resize it or choose an image-capable model.`,
        });
      }
    }
  });
  if (imageCount > c.imageMaxCount) {
    violations.push({
      index: -1, kind: 'image', ceiling: 'imageMaxCount',
      limit: c.imageMaxCount, actual: imageCount,
      reason: `Too many images: ${imageCount} attached — over the ${c.imageMaxCount}-image client-default ceiling for an unknown-capability route. Remove some images.`,
    });
  }
  return violations;
}

export interface GateReasonView {
  index: number;
  kind: string;
  name: string;
  reason: string;
  source: 'session' | 'client-ceiling';
}

export interface GateRoutingView {
  index: number;
  name: string;
  kind: string;
  /** Visible routing/provenance label; never a silent substitution. */
  label: string;
}

export interface GatePresentation {
  state: 'ok' | 'convert' | 'blocked';
  occasion: ModalityGateOccasion;
  verdict: ModalityVerdict;
  reasons: GateReasonView[];
  routing: GateRoutingView[];
  /** True when any attachment proceeds only under client ceilings. */
  constrainedUnknown: boolean;
  ceilingLabel?: string;
  /** Action focusing the model selector (M-01 known text-only route). */
  focusModelSelector: boolean;
  /** Explicit confirm-to-remove list; removal is never silent (M-03). */
  confirmRemove: { index: number; name: string; kind: string }[];
  requiresConfirmToRemove: boolean;
  headline: string;
}

function routingLabel(
  model: CodingModel | undefined | null,
  att: GateAttachment,
  convertIndexes: ReadonlySet<number>,
  index: number,
): string {
  const kind = attachmentKind(att);
  if (convertIndexes.has(index)) return 'derived text (extracted) — sent as text with provenance';
  if (kind === 'pdf') {
    return model?.pdfHandling === 'native' ? 'native PDF part' : 'PDF part per catalog pdfHandling';
  }
  if (kind === 'image') return 'native image part';
  if (kind === 'audio' || kind === 'video') {
    const declared = model?.inputModalities?.includes(kind) === true;
    return declared
      ? `native ${kind} part`
      : `${kind} pipeline unavailable — backend blocked (B-CAT)`;
  }
  return 'referenced — excerpted at send';
}

/**
 * Render one session verdict (attach, or re-gate at
 * send/retry/switch/heal/profile/resume) plus ceiling facts.
 */
export function presentModalityGate(
  model: CodingModel | undefined | null,
  attachments: readonly GateAttachment[],
  occasion: ModalityGateOccasion = 'attach',
): GatePresentation {
  const verdict =
    occasion === 'attach'
      ? canAcceptAttachments(model, attachments)
      : reGateAttachments(model, attachments, occasion);
  const ceilingViolations = checkClientCeilings(model, attachments);
  const reasons: GateReasonView[] = [];
  if (verdict.outcome === 'blocked') {
    for (const r of verdict.reasons) {
      reasons.push({
        index: r.index, kind: r.kind,
        name: r.index >= 0 ? (attachments[r.index]?.name ?? `attachment ${r.index + 1}`) : 'images',
        reason: r.reason, source: 'session',
      });
    }
  }
  for (const v of ceilingViolations) {
    reasons.push({
      index: v.index, kind: v.kind,
      name: v.index >= 0 ? (attachments[v.index]?.name ?? `attachment ${v.index + 1}`) : 'images',
      reason: v.reason, source: 'client-ceiling',
    });
  }
  const blocked = verdict.outcome === 'blocked' || ceilingViolations.length > 0;
  const convertIndexes = new Set(
    verdict.outcome === 'convert' ? verdict.convert.map((x) => x.index) : [],
  );
  const routing = attachments.map((att, index) => ({
    index,
    name: att.name ?? `attachment ${index + 1}`,
    kind: attachmentKind(att),
    label: routingLabel(model, att, convertIndexes, index),
  }));
  const constrainedUnknown = attachments.some((att, index) =>
    capabilityUnknown(model, attachmentKind(att)) &&
    !convertIndexes.has(index) &&
    attachmentKind(att) !== 'text' &&
    attachmentKind(att) !== 'file',
  );
  const confirmRemove = blocked
    ? reasons
        .filter((r) => r.index >= 0)
        .map((r) => ({ index: r.index, name: r.name, kind: r.kind }))
    : [];
  // Dedupe confirm entries by index (session + ceiling may both name one).
  const seen = new Set<number>();
  const confirmList = confirmRemove.filter((r) => {
    if (seen.has(r.index)) return false;
    seen.add(r.index);
    return true;
  });
  const headline = blocked
    ? 'Attachments cannot be sent to the selected model. Nothing was removed — choose a capable model, or confirm removing the listed attachments.'
    : verdict.outcome === 'convert'
      ? 'PDFs will be sent as extracted derived text with provenance — the originals are not sent natively.'
      : constrainedUnknown
        ? `Media support is unknown for the selected model; attachments proceed only under the ${CLIENT_CEILING_LABEL}.`
        : 'Attachments pass the modality gate.';
  return {
    state: blocked ? 'blocked' : verdict.outcome,
    occasion,
    verdict,
    reasons,
    routing,
    constrainedUnknown,
    ...(constrainedUnknown ? { ceilingLabel: CLIENT_CEILING_LABEL } : {}),
    focusModelSelector: blocked,
    confirmRemove: confirmList,
    requiresConfirmToRemove: blocked && occasion === 'send',
    headline,
  };
}
