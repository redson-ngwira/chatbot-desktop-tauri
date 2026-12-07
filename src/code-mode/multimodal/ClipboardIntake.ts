// Paste/drop intake (M-04/M-05/M-07…M-10): DataTransfer first; the
// host `clipboardFiles()` seam runs ONLY inside the gesture when the
// DataTransfer yields nothing — never polled. Busy refuses audibly.
import {
  CLIENT_DEFAULT_CEILINGS,
  intakeKindForMime,
  unsupportedMimeReason,
} from './ModalityGate.ts';
import {
  MAX_CONTEXT_FILES,
  includedCount,
  type TrayItem,
} from './trayModel.ts';

/** Spoken busy refusal (M-05): the silent-return drop is a defect. */
export const BUSY_INTAKE_MESSAGE =
  'Wait for the current response to finish before pasting files — ' +
  'your clipboard is untouched, so you can paste again when it ends.';

export interface IntakeCandidate {
  name: string;
  mime: string;
  sizeBytes?: number;
  lastModified?: number;
}

/** Structural DataTransfer seam (host supplies the real event object). */
export interface DataTransferLike {
  files?: Iterable<IntakeCandidate>;
  items?: Iterable<{
    kind?: string;
    type?: string;
    getAsFile?: () => IntakeCandidate | null;
  }>;
}

export type IntakeSource = 'data-transfer' | 'host-seam' | 'none';

/** DataTransfer files first, then items (`kind === 'file'`). Pure. */
export function extractDataTransferFiles(
  transfer: DataTransferLike,
): IntakeCandidate[] {
  const fromFiles = [...(transfer.files ?? [])];
  if (fromFiles.length > 0) return fromFiles;
  const fromItems: IntakeCandidate[] = [];
  for (const item of transfer.items ?? []) {
    if (item.kind !== undefined && item.kind !== 'file') continue;
    const file = item.getAsFile?.();
    if (file !== null && file !== undefined) fromItems.push(file);
  }
  return fromItems;
}

/**
 * Resolve one paste/drop gesture. `hostClipboardFiles` (the runtime
 * `clipboardFiles()` seam) is invoked only when the DataTransfer
 * yields nothing — and only from this gesture call, never polled.
 */
export async function intakeFromTransfer(
  transfer: DataTransferLike,
  hostClipboardFiles?: () => Promise<readonly IntakeCandidate[]>,
): Promise<{ files: IntakeCandidate[]; source: IntakeSource }> {
  const files = extractDataTransferFiles(transfer);
  if (files.length > 0) return { files, source: 'data-transfer' };
  if (hostClipboardFiles !== undefined) {
    const hosted = [...(await hostClipboardFiles())];
    if (hosted.length > 0) return { files: hosted, source: 'host-seam' };
  }
  return { files: [], source: 'none' };
}

/** Device-door dedupe key (M-10): name + size + lastModified. */
export function dedupeKey(candidate: IntakeCandidate): string {
  return `${candidate.name}\u0000${candidate.sizeBytes ?? ''}\u0000${candidate.lastModified ?? ''}`;
}

export type IntakeOutcomeStatus =
  | 'added'
  | 'refused-busy'
  | 'refused-duplicate'
  | 'refused-unsupported'
  | 'refused-pipeline-blocked'
  | 'refused-too-large'
  | 'refused-batch-overflow';

export interface IntakeOutcome {
  name: string;
  status: IntakeOutcomeStatus;
  reason?: string;
}

export interface AdmitIntakeResult {
  /** Existing tray items plus admitted ones (unchanged on batch reject). */
  items: TrayItem[];
  outcomes: IntakeOutcome[];
  /** The one summary live-region text (M-09); '' when nothing happened. */
  summary: string;
  /** Single whole-batch rejection message (M-09/B3), when it applies. */
  batchRejected?: string;
}

let intakeSeq = 0;
function nextIntakeId(name: string): string {
  intakeSeq += 1;
  return `intake-${intakeSeq}-${name}`;
}

/**
 * One summary live region for partial batches (M-09), e.g.
 * "2 added · `big.mov` too large · `scan.tiff` unsupported".
 * Whole-batch pre-queue rejection stays a single message (B3).
 */
export function buildBatchSummary(
  outcomes: readonly IntakeOutcome[],
  batchRejected?: string,
): string {
  if (batchRejected !== undefined) return batchRejected;
  const added = outcomes.filter((o) => o.status === 'added').length;
  const parts: string[] = [];
  if (added > 0) parts.push(`${added} added`);
  for (const outcome of outcomes) {
    if (outcome.status === 'added') continue;
    const why =
      outcome.status === 'refused-duplicate'
        ? 'already attached'
        : outcome.status === 'refused-too-large'
          ? 'too large'
          : outcome.status === 'refused-unsupported'
            ? 'unsupported'
            : outcome.status === 'refused-pipeline-blocked'
              ? 'pipeline unavailable'
              : outcome.status === 'refused-busy'
                ? 'refused while busy'
                : 'not added';
    parts.push(`\`${outcome.name}\` ${why}`);
  }
  return parts.join(' · ');
}

export interface AdmitIntakeOptions {
  /** Busy paste/drop refuses audibly and adds nothing (M-05). */
  busy: boolean;
  /** Apply the labelled unknown-capability byte ceilings (M-12/M-13). */
  enforceUnknownCeilings?: boolean;
  maxContextFiles?: number;
}

/**
 * Admit a device-door batch onto the tray. Whole-batch count
 * overflow rejects everything with one message and leaves existing
 * attachments untouched (B3); otherwise per-file outcomes are
 * reported in the single summary region while valid files attach.
 */
export function admitIntake(
  existing: readonly TrayItem[],
  incoming: readonly IntakeCandidate[],
  options: AdmitIntakeOptions & { existingKeys?: readonly string[] },
): AdmitIntakeResult {
  const max = options.maxContextFiles ?? MAX_CONTEXT_FILES;
  if (options.busy) {
    const outcomes = incoming.map((c) => ({
      name: c.name, status: 'refused-busy' as const, reason: BUSY_INTAKE_MESSAGE,
    }));
    return {
      items: [...existing], outcomes,
      summary: BUSY_INTAKE_MESSAGE,
    };
  }
  if (includedCount(existing) + incoming.length > max) {
    const batchRejected =
      `Nothing was added: ${incoming.length} files would exceed the ` +
      `${max}-attachment limit (${includedCount(existing)} of ${max} included). ` +
      'Remove an attachment, then paste again.';
    return {
      items: [...existing],
      outcomes: incoming.map((c) => ({
        name: c.name, status: 'refused-batch-overflow' as const, reason: batchRejected,
      })),
      summary: batchRejected,
      batchRejected,
    };
  }
  const seen = new Set<string>([
    ...(options.existingKeys ?? []),
    ...existing.map((i) => dedupeKey({ name: i.name, mime: i.mime ?? '', sizeBytes: i.bytes })),
  ]);
  const items: TrayItem[] = [...existing];
  const outcomes: IntakeOutcome[] = [];
  const ceilings = CLIENT_DEFAULT_CEILINGS;
  for (const candidate of incoming) {
    const key = dedupeKey(candidate);
    if (seen.has(key)) {
      outcomes.push({
        name: candidate.name, status: 'refused-duplicate',
        reason: `${candidate.name} is already attached.`,
      });
      continue;
    }
    const kind = intakeKindForMime(candidate.mime);
    if (kind === 'unsupported') {
      outcomes.push({
        name: candidate.name, status: 'refused-unsupported',
        reason: unsupportedMimeReason(candidate.name, candidate.mime),
      });
      continue;
    }
    if (kind === 'audio' || kind === 'video') {
      outcomes.push({
        name: candidate.name, status: 'refused-pipeline-blocked',
        reason: `${candidate.name}: ${kind} pipelines are unavailable until the backend supplies them (B-CAT); nothing was attached.`,
      });
      continue;
    }
    if (
      options.enforceUnknownCeilings === true &&
      candidate.sizeBytes !== undefined &&
      ((kind === 'image' && candidate.sizeBytes > ceilings.imageMaxBytes) ||
        (kind === 'pdf' && candidate.sizeBytes > ceilings.pdfMaxBytes))
    ) {
      outcomes.push({
        name: candidate.name, status: 'refused-too-large',
        reason: `${candidate.name} exceeds the client-default ceiling for an unknown-capability route.`,
      });
      continue;
    }
    seen.add(key);
    items.push({
      id: nextIntakeId(candidate.name),
      name: candidate.name,
      grammar: 'upload',
      kind,
      mime: candidate.mime,
      state: 'queued',
      bytes: candidate.sizeBytes,
    });
    outcomes.push({ name: candidate.name, status: 'added' });
  }
  return { items, outcomes, summary: buildBatchSummary(outcomes) };
}

/**
 * Replace… (M-07): the original stays unless the replacement
 * validates; a valid replacement takes the same slot (order/caps
 * unchanged). Validating/uploading the candidate is the host's job;
 * `isValid` carries that verdict in.
 */
export function replaceTrayItem(
  existing: readonly TrayItem[],
  id: string,
  candidate: IntakeCandidate,
  isValid: boolean,
): { items: TrayItem[]; replaced: boolean; reason?: string } {
  const index = existing.findIndex((i) => i.id === id);
  if (index < 0) return { items: [...existing], replaced: false, reason: 'Attachment not found.' };
  if (!isValid) {
    return {
      items: [...existing], replaced: false,
      reason: `${candidate.name} did not validate — the original attachment stays.`,
    };
  }
  const original = existing[index];
  const items = [...existing];
  items[index] = {
    ...original,
    name: candidate.name,
    mime: candidate.mime,
    bytes: candidate.sizeBytes,
    state: original.grammar === 'upload' ? 'queued' : 'reading',
    progressPercent: null,
    readmissionRequired: undefined,
  };
  return { items, replaced: true };
}

/** Progress honesty (M-08): percent only from real byte callbacks. */
export type IntakeProgress =
  | { kind: 'percent'; percent: number }
  | { kind: 'indeterminate' };

export function progressFromBytes(
  bytesSent: number | null | undefined,
  totalBytes: number | null | undefined,
): IntakeProgress {
  if (
    bytesSent === null || bytesSent === undefined ||
    totalBytes === null || totalBytes === undefined ||
    !Number.isFinite(bytesSent) || !Number.isFinite(totalBytes) ||
    totalBytes <= 0 || bytesSent < 0
  ) {
    return { kind: 'indeterminate' };
  }
  const percent = Math.min(100, Math.round((bytesSent / totalBytes) * 100));
  return { kind: 'percent', percent };
}

export function progressLabel(progress: IntakeProgress): string {
  return progress.kind === 'percent' ? `${progress.percent}%` : 'Working…';
}
