// Pending-question pure model (C-47). Landed producer shape
// (session/loop/toolCalls.ts): `PendingQuestion {callId, question,
// options:{id,label}[], multiSelect, timeoutMs?, blocking,
// allowOther, deadlineMs?}` — this producer awaits the answer, so
// blocking rides true — and `QuestionAnswerInput {selectedOptionIds?,
// text?|freeText?}`. The brief's `optionIds` spelling is emitted
// alongside `selectedOptionIds` so either consumer reads the ids.
// The card surface is single-answer by label in its original shape,
// so label→id mapping lives here (never in the card): a label
// matching an option becomes that option's id; anything else is the
// Other free text. The card renders non-modal even when blocking
// (that is the C-47 surface shape) and never auto-answers —
// `timeoutMs` only drives the shown countdown seconds.

import type { QuestionRequest } from './QuestionCard.tsx';

export interface PendingQuestionOption { id: string; label: string }

export interface PendingQuestion {
  callId: string;
  question: string;
  options: readonly PendingQuestionOption[];
  multiSelect: boolean;
  timeoutMs?: number | null;
  blocking?: boolean;
  allowOther?: boolean;
  deadlineMs?: number | null;
}

export interface QuestionAnswer {
  /** Landed producer spelling (toolCalls.QuestionAnswer). */
  selectedOptionIds: string[];
  /** Brief contract spelling, emitted alongside for compatibility. */
  optionIds: string[];
  text?: string;
}

function answerOf(optionIds: string[], text?: string): QuestionAnswer {
  return {
    selectedOptionIds: optionIds,
    optionIds,
    ...(text !== undefined ? { text } : {}),
  };
}

/** Countdown seconds shown by the card; absent/zero timeout = none. */
export function questionAutoContinueSeconds(timeoutMs: number | null | undefined): number | undefined {
  if (timeoutMs === undefined || timeoutMs === null || !Number.isFinite(timeoutMs) || timeoutMs <= 0) return undefined;
  return Math.ceil(timeoutMs / 1000);
}

/** Remaining countdown seconds for a deadline (pure, testable). */
export function questionRemainingSeconds(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export function questionRequestOf(pending: PendingQuestion): QuestionRequest {
  const seconds = questionAutoContinueSeconds(pending.timeoutMs);
  return {
    callId: pending.callId,
    question: pending.question,
    choices: pending.options.map((o) => ({ id: o.id, label: o.label })),
    blocking: pending.blocking === true,
    allowOther: pending.allowOther !== false,
    multiSelect: pending.multiSelect === true,
    ...(seconds !== undefined ? { autoContinueSeconds: seconds } : {}),
  };
}

/** Single-answer card submission (a label, or Other free text). */
export function answerFromCardText(
  pending: PendingQuestion, submitted: string,
): QuestionAnswer {
  const match = pending.options.find((o) => o.label === submitted);
  return match !== undefined
    ? answerOf([match.id])
    : answerOf([], submitted);
}

/** Multi-select toggle over option ids (order-preserving). */
export function toggleOptionId(selected: readonly string[], id: string): string[] {
  return selected.includes(id)
    ? selected.filter((s) => s !== id)
    : [...selected, id];
}
