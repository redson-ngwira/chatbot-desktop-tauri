// Live producer-seam consumption for CodeConversation (C-47 +
// coordinator live-tool contract). The producer landed at the
// coordinator (session/loop/send.ts TaskRunCoordinator
// pendingQuestion/answerQuestion/skipQuestion + SendDeps
// onLiveTool/onPendingQuestion); the ShellSession facade does not
// forward it yet (useShellSession/compositionModel — sibling
// owned). The session facade object is re-created per render, so
// both hooks read it through a ref and poll at the same 200ms
// cadence as the live-approval surface (useShellSession);
// subscriptions are attempted lazily and once. Every member is
// optional by design: absent facade forwarding returns empty
// facts and renders nothing — seam-ready, never fake rows.

import { useEffect, useRef, useState } from 'react';
import type { LiveToolCall } from './steps.ts';
import {
  liveToolsFromEvents, type LiveToolEvent,
} from './liveToolModel.ts';
import type { PendingQuestion, QuestionAnswer } from './QuestionModel.ts';

export interface LiveSeamSource {
  pendingQuestion?: () => PendingQuestion | null;
  livePendingQuestion?: PendingQuestion | null;
  answerQuestion?: (
    callId: string, answer: QuestionAnswer,
  ) => boolean | void | Promise<boolean | void>;
  /** Landed producer: Esc resolves as skip at the source (no answer). */
  skipQuestion?: (callId: string) => boolean | void;
  onPendingQuestion?: (
    cb: (question: PendingQuestion | null) => void,
  ) => (() => void) | void;
  onLiveTool?: (cb: (event: LiveToolEvent) => void) => (() => void) | void;
  liveTools?: readonly LiveToolCall[];
  liveToolEvents?: readonly LiveToolEvent[];
}

const MAX_EVENTS = 200;

function useSeamRef(source: LiveSeamSource | null | undefined) {
  const ref = useRef<LiveSeamSource | null>(source ?? null);
  ref.current = source ?? null;
  return ref;
}

/** Live tail rows from `onLiveTool` events (or a ready-made list). */
export function useLiveToolCalls(
  source: LiveSeamSource | null | undefined, active: boolean,
): LiveToolCall[] {
  const seamRef = useSeamRef(source);
  const [events, setEvents] = useState<LiveToolEvent[]>([]);

  useEffect(() => {
    if (!active) {
      setEvents((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let unsubscribe: (() => void) | void;
    let subscribed = false;
    const trySubscribe = (): void => {
      if (subscribed) return;
      const onLiveTool = seamRef.current?.onLiveTool;
      if (typeof onLiveTool !== 'function') return;
      subscribed = true;
      try {
        unsubscribe = onLiveTool((event) => {
          setEvents((prev) => [...prev.slice(-(MAX_EVENTS - 1)), event]);
        });
      } catch { /* producer absent mid-flight: polling list still applies */ }
    };
    trySubscribe();
    const timer = setInterval(trySubscribe, 200);
    return () => {
      clearInterval(timer);
      try { unsubscribe?.(); } catch { /* already gone */ }
    };
  }, [active, seamRef]);

  const direct = source?.liveTools;
  if (direct !== undefined) return [...direct];
  const directEvents = source?.liveToolEvents;
  if (directEvents !== undefined) return liveToolsFromEvents(directEvents);
  return liveToolsFromEvents(events);
}

export interface PendingQuestionState {
  pending: PendingQuestion | null;
  notice: string;
  answer(answer: QuestionAnswer): void;
  /** Local dismissal only: Esc records no answer at the producer. */
  dismiss(): void;
}

/** Polling + callback consumption of the pending-question seam. */
export function usePendingQuestion(
  source: LiveSeamSource | null | undefined, active: boolean,
): PendingQuestionState {
  const seamRef = useSeamRef(source);
  const [remote, setRemote] = useState<PendingQuestion | null>(null);
  const [settledIds, setSettledIds] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let unsubscribe: (() => void) | void;
    let subscribed = false;
    const accept = (question: PendingQuestion | null): void => {
      // Shape-guard: a mis-shaped callback argument must never
      // mount a card (the producer callback may be invoked with
      // values only the poll path understands).
      if (question !== null && question !== undefined &&
          (typeof question.callId !== 'string' || question.callId === '' ||
           typeof question.question !== 'string' || !Array.isArray(question.options))) {
        return;
      }
      setRemote((prev) => (
        prev?.callId === question?.callId &&
        prev?.question === question?.question ? prev : question ?? null));
    };
    const trySubscribe = (): void => {
      if (subscribed) return;
      const onPending = seamRef.current?.onPendingQuestion;
      if (typeof onPending !== 'function') return;
      subscribed = true;
      try { unsubscribe = onPending(accept); } catch { /* poll still applies */ }
    };
    const poll = (): void => {
      trySubscribe();
      const seam = seamRef.current;
      if (seam === null) return;
      if (seam.livePendingQuestion !== undefined) accept(seam.livePendingQuestion);
      else if (typeof seam.pendingQuestion === 'function') accept(seam.pendingQuestion());
    };
    poll();
    if (!active) return () => { try { unsubscribe?.(); } catch { /* already gone */ } };
    const timer = setInterval(poll, 200);
    return () => {
      clearInterval(timer);
      try { unsubscribe?.(); } catch { /* already gone */ }
    };
  }, [active, seamRef]);

  const pending = remote !== null && !settledIds.has(remote.callId) ? remote : null;
  const settle = (callId: string): void => {
    setSettledIds((prev) => (prev.has(callId) ? prev : new Set(prev).add(callId)));
    setRemote((prev) => (prev?.callId === callId ? null : prev));
  };
  const answer = (value: QuestionAnswer): void => {
    if (pending === null) return;
    const callId = pending.callId;
    let result: ReturnType<NonNullable<LiveSeamSource['answerQuestion']>>;
    try { result = seamRef.current?.answerQuestion?.(callId, value); }
    catch {
      setNotice('Your answer could not be sent — try again.');
      return;
    }
    if (result !== undefined && typeof (result as Promise<boolean>).then === 'function') {
      void (result as Promise<boolean | void>).then((ok) => {
        if (ok === false) setNotice('Your answer was not accepted — try again.');
        else { setNotice(''); settle(callId); }
      }).catch(() => setNotice('Your answer could not be sent — try again.'));
      return;
    }
    if (result === false) {
      setNotice('Your answer was not accepted — try again.');
      return;
    }
    setNotice('');
    settle(callId);
  };
  const dismiss = (): void => {
    if (pending === null) return;
    try { seamRef.current?.skipQuestion?.(pending.callId); } catch { /* local settle still applies */ }
    settle(pending.callId);
  };
  return { pending, notice, answer, dismiss };
}
