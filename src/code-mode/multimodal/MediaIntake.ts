// F22-sequenced media halves (M-17/M-18/M-20/M-23…M-27 client
// contracts): folder-chip expansion model, transcript-first
// audio/video labels, and the named unavailable-by-catalogue states
// for backend pipelines. Pipelines themselves are B-CAT blocked
// (M-16); nothing here fakes an extraction, transcript, or chunk.
import type { AttachmentManifest } from './derivedTextModel.ts';

/** M-17 shipped guidance until the F22-T3 experiment picks a branch. */
export const FOLDER_DROP_GUIDANCE =
  'Drop individual files onto the composer. To reference a folder, ' +
  'use the project-root gesture — folders never attach as uploads.';

export const FOLDER_LISTED_CAP = 100;

export interface FolderExpansionInput {
  totalEntries: number;
  /** Entries excluded before listing (host fence/count), if known. */
  hostExcluded?: number;
  /** Host root/containment verdict (identical to `@`, F-11). */
  insideProjectRoot: boolean;
}

export type FolderExpansion =
  | {
      status: 'refused-outside-root';
      guidance: string;
      countsAsContextPath: 0;
    }
  | {
      /** Model only: the F22-T3 branch experiment is still pending. */
      status: 'modelled-f22-branch-pending';
      label: string;
      listed: number;
      total: number;
      excluded: number;
      /** One folder chip = 1 context path toward MAX_CONTEXT_FILES. */
      countsAsContextPath: 1;
    };

export function expandFolder(
  input: FolderExpansionInput,
  listedCap: number = FOLDER_LISTED_CAP,
): FolderExpansion {
  if (!input.insideProjectRoot) {
    return {
      status: 'refused-outside-root',
      guidance:
        'That folder is outside the project root. ' +
        'Open the project root first, then reference the folder with the project-root gesture.',
      countsAsContextPath: 0,
    };
  }
  const total = Math.max(0, Math.floor(input.totalEntries));
  const listed = Math.min(listedCap, total);
  const excluded = total - listed + Math.max(0, input.hostExcluded ?? 0);
  return {
    status: 'modelled-f22-branch-pending',
    label: 'referenced folder — excerpted at send',
    listed,
    total,
    excluded,
    countsAsContextPath: 1,
  };
}

export function folderExpansionLabel(expansion: FolderExpansion): string {
  if (expansion.status === 'refused-outside-root') return expansion.guidance;
  return `${expansion.label} · ${expansion.listed} listed of ${expansion.total} · ${expansion.excluded} excluded`;
}

// --- Audio/video transcript-first (M-20; pipelines B-CAT) ------------------

/** Named unavailable state while M-16 supplies no pipeline (B11). */
export const PIPELINE_BLOCKED_LABEL =
  'Unavailable — backend pipeline blocked (B-CAT)';

export type AudioIntakeState = 'transcribing' | 'ready-to-insert' | 'inserted';

export function audioStateLabel(state: AudioIntakeState): string {
  switch (state) {
    case 'transcribing':
      return 'Transcribing';
    case 'ready-to-insert':
      return 'Transcript ready — press “Insert transcript” to add it at the caret';
    case 'inserted':
      return 'Transcript inserted';
  }
}

/**
 * Explicit Insert-transcript action only (M-20): appends at the
 * caret through the normal path; audio never silently mutates the
 * draft. Pure caret splice over the current selection.
 */
export function insertTranscriptAtCaret(
  draft: string,
  selectionStart: number,
  selectionEnd: number,
  transcript: string,
): { text: string; caret: number } {
  const start = Math.max(0, Math.min(selectionStart, draft.length));
  const end = Math.max(start, Math.min(selectionEnd, draft.length));
  const text = draft.slice(0, start) + transcript + draft.slice(end);
  return { text, caret: start + transcript.length };
}

export function videoPlanLabel(durationSec: number, approxVideoTokensAt1Fps?: number): string {
  const minutes = Math.round((durationSec / 60) * 10) / 10;
  const duration = minutes >= 1 ? `${minutes} min` : `${Math.round(durationSec)} sec`;
  const base = `${duration} — will be transcribed`;
  return approxVideoTokensAt1Fps !== undefined
    ? `${base} · ≈${approxVideoTokensAt1Fps.toLocaleString('en-US')} video tokens at 1 FPS`
    : `${base} · frames only for intervals you cite`;
}

// --- Blocked pipeline client states (M-23…M-27 via M-16) -------------------

export type BlockedPipelineKind =
  | 'spreadsheet'
  | 'presentation'
  | 'word-document'
  | 'notebook'
  | 'archive'
  | 'dataset';

/**
 * Fixed client contract while B-CAT fields are absent (B12): the
 * chip renders this named state with the manifest shape fixed here
 * (preview = payload, `truncated` visible) and NO fabricated
 * extraction — counts stay empty until a pipeline supplies them.
 */
export interface UnavailablePipelineState {
  kind: BlockedPipelineKind;
  status: 'unavailable-by-catalogue';
  label: string;
  manifest: AttachmentManifest;
}

export function unavailablePipelineState(kind: BlockedPipelineKind): UnavailablePipelineState {
  return {
    kind,
    status: 'unavailable-by-catalogue',
    label: PIPELINE_BLOCKED_LABEL,
    manifest: {
      kind,
      truncated: false,
      counts: {},
    },
  };
}

// F22 halves split for budget (FolderDrop.ts / TranscriptModel.ts);
// re-exported here so MediaIntake stays the single import home.
export {
  FOLDER_ENTRY_CAPS, checkFolderEntryCaps, collectDroppedEntries,
  planFolderDrop, validateDroppedEntryPath,
  type CollectedDroppedEntries, type DroppedEntryLike, type DroppedEntryItemLike,
  type FolderCapsVerdict, type FolderDropBranch, type FolderDropPlan,
  type FolderDropProbe, type FolderEntryInfo,
} from './FolderDrop.ts';
export {
  admitAudio, citedFramesLabel, deriveSpeechState, planTranscriptInsert,
  validateCitedIntervals,
  type AudioAdmission, type CitedInterval, type SpeechState, type TranscriptInsertPlan,
} from './TranscriptModel.ts';
