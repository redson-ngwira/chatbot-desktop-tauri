// Reader-attributed follow scrolling (C-24, PLAN F6-T5; V-05 constant).
// One documented threshold: FOLLOW_THRESHOLD_PX = 48. Programmatic
// writes are attributed to the program and never unfollow; only
// reader deviations unfollow. Semantic anchors survive prepends by
// adjusting scrollTop by the added height. Pure: DOM edges live in
// Timeline.tsx, which feeds this reducer its scroll events.

export const FOLLOW_THRESHOLD_PX = 48;

export interface ScrollMetrics {
  scrollTop: number; scrollHeight: number; clientHeight: number;
}

export function distanceFromBottom(m: ScrollMetrics): number {
  return Math.max(0, m.scrollHeight - m.scrollTop - m.clientHeight);
}

export function isWithinFollowThreshold(
  m: ScrollMetrics, threshold: number = FOLLOW_THRESHOLD_PX,
): boolean {
  return distanceFromBottom(m) <= threshold;
}

/** True when a scroll event matches a recorded programmatic write. */
export function isProgrammaticScroll(
  m: ScrollMetrics, expectedTop: number | null,
): boolean {
  return expectedTop !== null && Math.abs(m.scrollTop - expectedTop) < 1;
}

export interface ScrollFollowState {
  following: boolean;
  streaming: boolean;
  expectedProgrammaticTop: number | null;
}

export function initialScrollFollow(streaming = false): ScrollFollowState {
  return { following: true, streaming, expectedProgrammaticTop: null };
}

export type ScrollFollowEvent =
  | { type: 'reader-scroll'; metrics: ScrollMetrics }
  | { type: 'programmatic-scroll'; metrics: ScrollMetrics }
  | { type: 'content-appended' }
  | { type: 'jump-to-latest'; targetTop: number }
  | { type: 'reader-jump'; targetTop: number }
  | { type: 'set-streaming'; streaming: boolean }
  | { type: 'prepend'; addedHeight: number; scrollTop: number };

export interface ScrollFollowResult {
  state: ScrollFollowState;
  /** Caller pins scrollTop to the bottom when true. */
  pinToBottom: boolean;
  /** Set for prepends: the adjusted scrollTop to apply. */
  adjustedScrollTop?: number;
}

export function reduceScrollFollow(
  state: ScrollFollowState, event: ScrollFollowEvent,
): ScrollFollowResult {
  switch (event.type) {
    case 'programmatic-scroll':
      // Program writes (pin, anchor adjust) never change follow state.
      return { state: { ...state, expectedProgrammaticTop: null }, pinToBottom: false };
    case 'reader-scroll': {
      const following = isWithinFollowThreshold(event.metrics);
      return {
        state: { ...state, following, expectedProgrammaticTop: null },
        pinToBottom: false,
      };
    }
    case 'content-appended':
      return { state, pinToBottom: state.following };
    case 'jump-to-latest':
      return {
        state: { ...state, following: true, expectedProgrammaticTop: event.targetTop },
        pinToBottom: true,
      };
    case 'reader-jump':
      // TOC/anchor jumps are reader navigation: they unfollow.
      return {
        state: { ...state, following: false, expectedProgrammaticTop: event.targetTop },
        pinToBottom: false,
      };
    case 'set-streaming':
      return { state: { ...state, streaming: event.streaming }, pinToBottom: false };
    case 'prepend':
      return {
        state: { ...state, expectedProgrammaticTop: scrollTopAfterPrepend(event.scrollTop, event.addedHeight) },
        pinToBottom: false,
        adjustedScrollTop: scrollTopAfterPrepend(event.scrollTop, event.addedHeight),
      };
  }
}

/** Jump-to-latest chip: only while unfollowed during streaming (C-24). */
export function showsJumpChip(state: ScrollFollowState): boolean {
  return !state.following && state.streaming;
}

export function scrollTopAfterPrepend(scrollTop: number, addedHeight: number): number {
  return scrollTop + Math.max(0, addedHeight);
}

export function anchorIdForTurn(turnIndex: number): string {
  return `cm-conv-turn-${turnIndex}`;
}

/** ScrollTop that pins to the bottom for the given metrics. */
export function bottomScrollTop(m: ScrollMetrics): number {
  return Math.max(0, m.scrollHeight - m.clientHeight);
}
