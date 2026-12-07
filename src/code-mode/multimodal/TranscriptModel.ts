// M-20 speech/transcript + cited-interval models (F22-T3 halves,
// split from MediaIntake.ts for the <=300 budget; MediaIntake
// re-exports these names so existing imports stay stable).
import {
  PIPELINE_BLOCKED_LABEL,
  type AudioIntakeState,
} from './MediaIntake.ts';

// --- M-20 speech seam + transcript-insert semantics -----------------------
// RP-U22 speech rides execution-capabilities additively; the landed
// seam is catalogue-only refusal today, so admission derives from the
// advertisement structurally — absent/false = unavailable-by-platform.

export interface SpeechState {
  state: 'available' | 'unavailable-by-platform';
  reason?: string;
}

export function deriveSpeechState(
  capabilities: { speech?: unknown } | null | undefined,
): SpeechState {
  return capabilities?.speech === true
    ? { state: 'available' }
    : {
        state: 'unavailable-by-platform',
        reason: 'Speech-to-text is unavailable on this device (unavailable-by-platform) — audio cannot be transcribed yet; nothing was attached silently.',
      };
}

export type AudioAdmission =
  | { status: 'unavailable-by-platform'; label: string }
  | { status: 'admitted'; label: 'Transcribing' };

export function admitAudio(speech: SpeechState): AudioAdmission {
  return speech.state === 'available'
    ? { status: 'admitted', label: 'Transcribing' }
    : { status: 'unavailable-by-platform', label: speech.reason ?? PIPELINE_BLOCKED_LABEL };
}

export type TranscriptInsertPlan =
  | { kind: 'insert-transcript'; transcript: string }
  | { kind: 'refused'; reason: string };

/**
 * Explicit-insert gate (M-20): only a ready, non-empty transcript
 * yields an insert action; every other state refuses with a reason
 * and the draft stays untouched (audio never silently mutates it).
 */
export function planTranscriptInsert(
  state: AudioIntakeState | 'unavailable-by-platform',
  transcript: string | undefined,
): TranscriptInsertPlan {
  if (state === 'unavailable-by-platform') {
    return { kind: 'refused', reason: 'No transcript exists — speech-to-text is unavailable (unavailable-by-platform).' };
  }
  if (state !== 'ready-to-insert') {
    return { kind: 'refused', reason: `Transcript is not ready to insert (state: ${state}).` };
  }
  if (transcript === undefined || transcript.trim() === '') {
    return { kind: 'refused', reason: 'Transcript is empty — nothing to insert.' };
  }
  return { kind: 'insert-transcript', transcript };
}

// --- M-20 video cited intervals (frames seam model only) ------------------

export interface CitedInterval {
  startSec: number;
  endSec: number;
  label?: string;
}

export function validateCitedIntervals(
  intervals: readonly CitedInterval[],
  durationSec?: number,
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const iv of intervals) {
    if (!Number.isFinite(iv.startSec) || !Number.isFinite(iv.endSec) || iv.startSec < 0 || iv.endSec <= iv.startSec) {
      reasons.push(`invalid interval ${iv.startSec}s–${iv.endSec}s (end must exceed start)`);
    } else if (durationSec !== undefined && iv.endSec > durationSec) {
      reasons.push(`interval ends at ${iv.endSec}s, beyond the ${durationSec}s video`);
    }
  }
  return { ok: reasons.length === 0, reasons };
}

/** Frames sampled ONLY for cited intervals (1 FPS default), never whole-video. */
export function citedFramesLabel(
  intervals: readonly CitedInterval[],
  fps: number = 1,
): string {
  const seconds = intervals.reduce((n, iv) => n + Math.max(0, iv.endSec - iv.startSec), 0);
  const frames = Math.round(seconds * fps);
  return intervals.length === 0
    ? 'No intervals cited — no frames will be sent; transcript only.'
    : `${frames} frame${frames === 1 ? '' : 's'} at ${fps} FPS for ${intervals.length} cited interval${intervals.length === 1 ? '' : 's'} only.`;
}
