// Pure four-outcome submit plane (C-09…C-12, C-38…C-45, C-54a):
// idle=send, busy default=queue, accelerated=steer at the next step
// boundary (session S2-2 delivery phases), interrupt+send as a
// distinct two-step gesture, never a silent "busy, please wait".
// Also: composer postures/seat, the three IME guards (C-11),
// pending-row bucket derivation (conversation-derived presentation
// of session deliveryPhase, F-07 ruling), and failed-send
// draft/attachment retention with detached-echo retirement (C-40).
// No run semantics live here: outcomes are executed by the host
// through session/bridge seams.

export const INTAKE_IN_FLIGHT_REASON =
  'Wait for attachments to finish loading before sending.';
export const EMPTY_REASON = 'Write a message or attach a file first.';
export const APPROVAL_PENDING_REASON =
  'Answer the pending approval first — the composer is paused until you do.';
/** Short post-compositionend swallow window for Safari's late Enter. */
export const POST_COMPOSITION_SWALLOW_MS = 50;

/**
 * Interrupt+send fate (C-45/G-20), stated once. The gesture is a
 * labelled two-step sequence (stop, then send once settled) — it
 * never submits into an unsettled run (keyboard K5 rejection of the
 * atomic chord form; counted as a spec conflict, see folder report).
 */
export const INTERRUPT_SEND_FATE =
  'Interrupt sends pending steers now (labelled); the parked queue ' +
  'stays parked for when you continue, and nothing auto-fires into ' +
  'the aborted run. Stop first, then send — this prompt is kept.';
export const INTERRUPT_SEND_LABEL = 'Stop, then send this prompt';

import { SETTLING_REASON } from './composerPosture.ts';
import type { ComposerPosture } from './composerPosture.ts';

export {
  composerSeat, deriveComposerPosture, submitHint,
  type ComposerPosture, type PostureInput, type PostureView,
  type PrimarySeat, type SatisfyingControl,
} from './composerPosture.ts';

// --- Submit outcomes (C-09/C-12/C-43/C-44) ---------------------------

export type SubmitGesture = 'enter' | 'click' | 'accelerated' | 'interrupt-send';
export type SubmitAction = 'send' | 'queue' | 'steer' | 'interrupt-send' | 'refuse' | 'noop';
export type DeliveryClass = 'step-boundary' | 'turn-end';

export interface SubmitInput {
  posture: ComposerPosture;
  busy: boolean;
  text: string;
  attachmentCount: number;
  intakeInFlight?: boolean;
  approvalPending?: boolean;
  gesture: SubmitGesture;
}

export interface SubmitPlan {
  action: SubmitAction;
  deliveryClass: DeliveryClass;
  label: string;
  reason?: string;
}

/** `/`- or `!`-prefixed follow-ups wait for turn end (C-44). */
export function deliveryClassOf(text: string): DeliveryClass {
  const trimmed = text.trimStart();
  return trimmed.startsWith('/') || trimmed.startsWith('!')
    ? 'turn-end' : 'step-boundary';
}

export function isSideQuestion(text: string): boolean {
  return text.trimStart().startsWith('/btw ');
}

export function planSubmit(input: SubmitInput): SubmitPlan {
  const deliveryClass = deliveryClassOf(input.text);
  const refuse = (reason: string, label = 'Cannot send'): SubmitPlan =>
    ({ action: 'refuse', deliveryClass, label, reason });
  if (input.approvalPending === true) return refuse(APPROVAL_PENDING_REASON);
  if (input.posture === 'settling') return refuse(SETTLING_REASON);
  if (input.posture === 'inert') {
    return refuse('Open a folder first — the satisfying control stays live in the composer.');
  }
  if (input.posture === 'blocked') {
    return refuse('Choose a model first — the model seat and Refresh models stay live.');
  }
  if (input.intakeInFlight === true) return refuse(INTAKE_IN_FLIGHT_REASON);
  const actionable = input.text.trim() !== '' || input.attachmentCount > 0;
  if (!actionable) {
    return input.gesture === 'enter'
      ? { action: 'noop', deliveryClass, label: 'Nothing to send', reason: EMPTY_REASON }
      : refuse(EMPTY_REASON, 'Send unavailable');
  }
  if (!input.busy) {
    return { action: 'send', deliveryClass, label: 'Send' };
  }
  if (input.gesture === 'interrupt-send') {
    return {
      action: 'interrupt-send', deliveryClass,
      label: INTERRUPT_SEND_LABEL, reason: INTERRUPT_SEND_FATE,
    };
  }
  if (input.gesture === 'accelerated' && deliveryClass === 'step-boundary') {
    return { action: 'steer', deliveryClass, label: 'Steer at the next step' };
  }
  return {
    action: 'queue', deliveryClass,
    label: deliveryClass === 'turn-end'
      ? 'Queue — submitted at end of turn' : 'Queue',
  };
}

// --- IME / repeat guards (C-11, all three named guards) -------------

export interface KeyGuardInput {
  key: string;
  isComposing?: boolean;
  keyCode?: number;
  repeat?: boolean;
  defaultPrevented?: boolean;
  /** ms epoch of the last compositionend, or null/undefined. */
  compositionEndedAtMs?: number | null;
  nowMs?: number;
}

export function isInCompositionSwallowWindow(
  compositionEndedAtMs: number | null | undefined, nowMs: number,
  windowMs: number = POST_COMPOSITION_SWALLOW_MS,
): boolean {
  if (compositionEndedAtMs === null || compositionEndedAtMs === undefined) return false;
  const elapsed = nowMs - compositionEndedAtMs;
  return elapsed >= 0 && elapsed < windowMs;
}

export function guardKey(
  input: KeyGuardInput,
): { allowed: boolean; reason?: string } {
  if (input.defaultPrevented === true) return { allowed: false, reason: 'already-handled' };
  if (input.repeat === true) return { allowed: false, reason: 'held-key-repeat' };
  if (input.isComposing === true) return { allowed: false, reason: 'composition-enter' };
  if (input.keyCode === 229) return { allowed: false, reason: 'keycode-229' };
  const now = input.nowMs ?? Date.now();
  if (isInCompositionSwallowWindow(input.compositionEndedAtMs, now)) {
    return { allowed: false, reason: 'post-compositionend-window' };
  }
  return { allowed: true };
}

// --- Pending-row derivation (C-12/C-34/C-44; F-07 ruling) -----------

export type PendingBucket = 'queued' | 'steering' | 'rejected-to-end-of-turn';

export interface PendingView {
  bucket: PendingBucket;
  label: string;
  deliveryClass: DeliveryClass;
  sideQuestion: boolean;
  /** True while the run slot is still active. */
  running: boolean;
}

/**
 * Derive the tray presentation from session facts only. Session
 * persists `deliveryPhase` (`currentTurn`|`nextTurn`); the
 * `rejected-to-end-of-turn` bucket is conversation-derived
 * presentation of a steer whose window closed, never stored state.
 */
export function derivePendingView(input: {
  text: string;
  deliveryPhase?: 'currentTurn' | 'nextTurn' | string;
  busy: boolean;
  gesture?: 'queue' | 'steer';
  steerWindowOpen?: boolean;
}): PendingView {
  const deliveryClass = deliveryClassOf(input.text);
  const sideQuestion = isSideQuestion(input.text);
  const prefix = sideQuestion ? 'Side question — ' : '';
  if (!input.busy) {
    return {
      bucket: 'queued', deliveryClass, sideQuestion, running: false,
      label: `${prefix}When you continue`,
    };
  }
  const windowClosed = input.steerWindowOpen === false ||
    input.deliveryPhase === 'nextTurn';
  if (deliveryClass === 'turn-end') {
    return {
      bucket: input.gesture === 'steer' ? 'rejected-to-end-of-turn' : 'queued',
      deliveryClass, sideQuestion, running: true,
      label: `${prefix}Submitted at end of turn`,
    };
  }
  if (input.gesture === 'steer') {
    if (windowClosed) {
      return {
        bucket: 'rejected-to-end-of-turn', deliveryClass, sideQuestion,
        running: true, label: 'Submitted at end of turn',
      };
    }
    return {
      bucket: 'steering', deliveryClass, sideQuestion, running: true,
      label: 'Steering — before the next model step',
    };
  }
  if (input.deliveryPhase === 'nextTurn') {
    return {
      bucket: 'queued', deliveryClass, sideQuestion, running: true,
      label: 'Submitted at end of turn',
    };
  }
  return {
    bucket: 'queued', deliveryClass, sideQuestion, running: true,
    label: 'Queued — before the next model step',
  };
}

// --- Failed-send retention + detached echo (C-40) --------------------

export interface DraftSnapshot<T> {
  text: string;
  attachments: readonly T[];
}

/**
 * Optimistic user-turn echoes, registered BEFORE serialising the
 * send (the editor clears while admissions are in flight). Retire
 * atomically when the durable turn carries the same rpcId; on
 * failure the echo is removed (never a phantom turn) and its
 * snapshot restores draft + attachments intact.
 */
export class DetachedEchoRegistry<T> {
  private readonly echoes = new Map<string, DraftSnapshot<T> & { rpcId: string }>();

  register(rpcId: string, snapshot: DraftSnapshot<T>): void {
    this.echoes.set(rpcId, {
      rpcId, text: snapshot.text, attachments: [...snapshot.attachments],
    });
  }

  has(rpcId: string): boolean { return this.echoes.has(rpcId); }
  get size(): number { return this.echoes.size; }

  /** Retire on the durable turn with the same rpcId. */
  retireOnDurable(rpcId: string): boolean {
    return this.echoes.delete(rpcId);
  }

  /** Remove and return the snapshot for draft/attachment restore. */
  fail(rpcId: string): (DraftSnapshot<T> & { rpcId: string }) | null {
    const echo = this.echoes.get(rpcId);
    if (echo === undefined) return null;
    this.echoes.delete(rpcId);
    return echo;
  }

  list(): readonly (DraftSnapshot<T> & { rpcId: string })[] {
    return [...this.echoes.values()];
  }
}

export function restoreAfterFailedSend<T>(
  snapshot: DraftSnapshot<T>, cause: string,
): { text: string; attachments: T[]; notice: string } {
  return {
    text: snapshot.text,
    attachments: [...snapshot.attachments],
    notice: `Send failed: ${cause} Your draft and attachments were restored.`,
  };
}
