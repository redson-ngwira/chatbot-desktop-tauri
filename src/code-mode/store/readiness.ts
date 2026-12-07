// Readiness latch machine + banner slices (ST-06, ST-15, ST-20). Pure
// transitions only: the session bootstrap is the sole setter and fires
// exactly one of readiness/ready | readiness/failed after account-scope
// load settles or fails; this module owns the state, transitions, and
// guards, and never sets ready itself (profile reset aside).
//
// The Banner type is owned by errors-observability (F14a, E15/X-13) and
// imported here from its single home in runtime/events.ts — this store
// holds/dispatches banner slices of that type; the BannerStack renderer
// (14b) is shell-mounted. Banner data carries no callbacks ever.

import type { Banner, BannerRetryAction } from '../../runtime/events.ts';

export type { Banner, BannerRetryAction };

export type ReadinessStatus = 'pending' | 'ready' | 'failed';

/** Exactly {code, message, scope: "readiness"} (ST-15/G-45). */
export interface ReadinessError {
  code: string;
  message: string;
  scope: 'readiness';
}

export interface ReadinessState {
  status: ReadinessStatus;
  error: ReadinessError | null;
}

export const initialReadinessState: ReadinessState = { status: 'pending', error: null };

export type ReadinessAction =
  | { type: 'readiness/ready' }
  | { type: 'readiness/failed'; error: { code: string; message: string } }
  | { type: 'readiness/reset' };

const DEFAULT_FAILURE_MESSAGE = 'Code session failed to start.';

/**
 * Latch transitions (A-04/ST-20): ready and failed fire from pending
 * exactly once — repeats and post-terminal flips are no-ops returning
 * the same state. reset (profile change, owned by provider.tsx) returns
 * to pending from any state.
 */
export function readinessReducer(
  state: ReadinessState = initialReadinessState,
  action: ReadinessAction,
): ReadinessState {
  switch (action.type) {
    case 'readiness/ready':
      return state.status === 'pending' ? { status: 'ready', error: null } : state;
    case 'readiness/failed': {
      if (state.status !== 'pending') return state;
      const code =
        typeof action.error?.code === 'string' && action.error.code !== ''
          ? action.error.code
          : 'unknown';
      const message =
        typeof action.error?.message === 'string' && action.error.message !== ''
          ? action.error.message
          : DEFAULT_FAILURE_MESSAGE;
      return { status: 'failed', error: { code, message, scope: 'readiness' } };
    }
    case 'readiness/reset':
      return state.status === 'pending' && state.error === null
        ? state
        : { status: 'pending', error: null };
  }
}

/** ST-20 failure table: cause class -> scoped readiness error code. */
export type ReadinessFailureCause = 'storage-unavailable' | 'account-scope-load' | 'unknown';

export function readinessFailureFor(
  cause: ReadinessFailureCause,
  message?: string,
): ReadinessError {
  const text = typeof message === 'string' && message !== '' ? message : undefined;
  switch (cause) {
    case 'storage-unavailable':
      return {
        code: 'storage-unavailable',
        message: text ?? 'Local task storage is unavailable. Code cannot start.',
        scope: 'readiness',
      };
    case 'account-scope-load':
      return {
        code: 'account-scope-load-failed',
        message: text ?? 'Your account workspace could not be loaded.',
        scope: 'readiness',
      };
    case 'unknown':
      return { code: 'unknown', message: text ?? DEFAULT_FAILURE_MESSAGE, scope: 'readiness' };
  }
}

export function isReady(state: ReadinessState): boolean {
  return state.status === 'ready';
}

/** Session-needing commands await the latch instead of firing unchecked. */
export function canIssueSessionCommand(state: ReadinessState): boolean {
  return isReady(state);
}

export function assertSessionReady(state: ReadinessState): void {
  if (!isReady(state)) {
    throw new Error(`Code session is not ready (status: ${state.status}).`);
  }
}

// --- Banner slices (ST-15) -------------------------------------------------
// Data-only dispatch: push/dismiss/clearScope. A banner's retryAction
// {label, actionId} is rendered by the shell/errors stack, which maps
// actionId to its handler registry; the store never executes it.

export type BannerAction =
  | { type: 'banners/push'; banner: Banner }
  | { type: 'banners/dismiss'; id: string }
  | { type: 'banners/clearScope'; scope: string };

export function bannerReducer(
  banners: readonly Banner[] = [],
  action: BannerAction,
): readonly Banner[] {
  switch (action.type) {
    case 'banners/push': {
      const index = banners.findIndex((banner) => banner.id === action.banner.id);
      if (index < 0) return [...banners, action.banner];
      const next = [...banners];
      next[index] = action.banner;
      return next;
    }
    case 'banners/dismiss':
      return banners.some((banner) => banner.id === action.id)
        ? banners.filter((banner) => banner.id !== action.id)
        : banners;
    case 'banners/clearScope':
      return banners.some((banner) => banner.scope === action.scope)
        ? banners.filter((banner) => banner.scope !== action.scope)
        : banners;
  }
}
