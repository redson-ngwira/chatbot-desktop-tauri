// Search session: generation guard, scope binding, cancellation
// (SE-05, SE-15; F9 literal core). The host mints its own generation
// per call and cancels every older host generation on the next
// `begin_search` (state.rs); this session mirrors that with a local
// generation so a late response for a superseded, cancelled, or
// re-scoped search can never land. There is no bridge cancel command
// in ports/projects.ts today, so Stop = local generation bump (+ the
// optional parent-wired host-cancel seam); the next issued search
// cancels the older host flag. No raw invoke lives here.

import type { SearchMode, SearchPayload } from '../bridge/shapes/project.ts';
import { validateModeQuery } from './SearchModes.ts';

/** Bridge `code_project_matches` shape (injectable in tests). */
export type SearchFn = (args: {
  root: string;
  account?: string;
  query: string;
  mode?: SearchMode;
  include?: string[];
}) => Promise<SearchPayload>;

/** SE-15 scope the panel binds results to: project root + task/account. */
export interface SearchScope {
  root: string;
  account?: string | null;
}

export type SearchStatus = 'idle' | 'searching' | 'done' | 'cancelled' | 'stale' | 'error';

export interface SearchSessionState {
  status: SearchStatus;
  /** Local generation of the latest issued/cancelling action. */
  generation: number;
  /** Last host generation that landed (regression guard). */
  hostGeneration: number | null;
  scope: SearchScope | null;
  query: string;
  payload: SearchPayload | null;
  error: string | null;
}

export type DiscardReason = 'empty-query' | 'superseded' | 'stale-generation' | 'stale-scope';

export interface SearchOutcome {
  landed: boolean;
  reason?: DiscardReason;
}

/** Account scope only counts when non-empty (host overlay rule, SE-01). */
function normScope(scope: SearchScope): { root: string; account?: string } {
  const account = scope.account != null && scope.account !== '' ? scope.account : undefined;
  return account !== undefined ? { root: scope.root, account } : { root: scope.root };
}

function sameScope(a: SearchScope | null, b: SearchScope): boolean {
  if (a === null) return false;
  const na = normScope(a);
  return na.root === b.root && na.account === b.account;
}

export class SearchSession {
  #search: SearchFn;
  #onCancel: (() => void) | null;
  #listeners = new Set<() => void>();
  #state: SearchSessionState = {
    status: 'idle', generation: 0, hostGeneration: null,
    scope: null, query: '', payload: null, error: null,
  };

  constructor(deps: { search: SearchFn; onCancel?: () => void }) {
    this.#search = deps.search;
    this.#onCancel = deps.onCancel ?? null;
  }

  getSnapshot = (): SearchSessionState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  #set(patch: Partial<SearchSessionState>): void {
    this.#state = { ...this.#state, ...patch };
    for (const l of this.#listeners) l();
  }

  /**
   * Re-bind scope (SE-15). A change while searching or holding results
   * discards them under a labelled stale state — never re-homed under
   * the new root/task. In-flight responses are invalidated by the
   * generation bump and discarded on arrival.
   */
  setScope(scope: SearchScope): void {
    const next = normScope(scope);
    if (sameScope(this.#state.scope, next)) return;
    const generation = this.#state.generation + 1;
    const hadResults = this.#state.payload !== null || this.#state.status === 'searching';
    this.#set({
      generation, scope: next, payload: null, error: null,
      status: hadResults ? 'stale' : 'idle',
    });
  }

  /** Stop (SE-05): invalidate in-flight, clear to cancelled promptly. */
  cancel(): boolean {
    const { status } = this.#state;
    if (status !== 'searching' && status !== 'done') return false;
    this.#set({
      generation: this.#state.generation + 1,
      status: 'cancelled', payload: null, error: null,
    });
    this.#onCancel?.();
    return true;
  }

  async search(params: {
    scope: SearchScope;
    query: string;
    mode?: SearchMode;
    include?: string[];
  }): Promise<SearchOutcome> {
    const scope = normScope(params.scope);
    const query = params.query;
    if (query.trim() === '') return { landed: false, reason: 'empty-query' };
    // Per-mode validation (SE-10/11/17): invalid patterns land as a
    // named error state for that mode — never a literal fallback.
    const invalid = validateModeQuery(params.mode ?? 'literal', query);
    const generation = this.#state.generation + 1;
    if (invalid !== null) {
      // Lands as a named error; any in-flight older search is superseded.
      this.#set({ generation, scope, query, status: 'error', payload: null, error: invalid });
      return { landed: true };
    }
    this.#set({ generation, scope, query, status: 'searching', payload: null, error: null });
    let payload: SearchPayload;
    try {
      payload = await this.#search({
        root: scope.root,
        ...(scope.account !== undefined ? { account: scope.account } : {}),
        query,
        mode: params.mode ?? 'literal',
        ...(params.include !== undefined && params.include.length > 0
          ? { include: params.include }
          : {}),
      });
    } catch (cause: unknown) {
      if (this.#state.generation !== generation) return { landed: false, reason: 'superseded' };
      if (!sameScope(this.#state.scope, scope)) {
        this.#set({ status: 'stale', payload: null, error: null });
        return { landed: false, reason: 'stale-scope' };
      }
      // Named error exactly as the host reported it (e.g. regex
      // unavailable) — never retried as literal.
      const message = cause instanceof Error && cause.message !== ''
        ? cause.message
        : 'Search failed.';
      this.#set({ status: 'error', payload: null, error: message });
      return { landed: true };
    }
    if (this.#state.generation !== generation) return { landed: false, reason: 'superseded' };
    if (!sameScope(this.#state.scope, scope)) {
      this.#set({ status: 'stale', payload: null, error: null });
      return { landed: false, reason: 'stale-scope' };
    }
    const lastHost = this.#state.hostGeneration;
    if (lastHost !== null && payload.generation < lastHost) {
      this.#set({ status: 'stale', payload: null, error: null });
      return { landed: false, reason: 'stale-generation' };
    }
    this.#set({ status: 'done', payload, hostGeneration: payload.generation, error: null });
    return { landed: true };
  }
}

export function createSearchSession(deps: { search: SearchFn; onCancel?: () => void }): SearchSession {
  return new SearchSession(deps);
}
