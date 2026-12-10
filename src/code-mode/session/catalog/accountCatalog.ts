// Account catalog hook (session spec D6, M7-1/M7-5, D1-1/D1-5):
// fetched through the Rust proxy via the host runtime (cookies
// Rust-only), full entries retained whole per bridge B-C1 — never
// discarded to ids. Refresh is stale-while-revalidate, single-flight,
// with a failure notice keeping the previous list. Cache identity is
// `(accountHash, origin)` via bridge `api_origin_info` (RP-A9); the
// cache is in-memory only (persisted cache stays disabled per §D6
// until a persisted identity is ratified). Attempt guard: every fetch
// carries a monotonic generation; a response whose generation is no
// longer current (account changed, newer refresh started) is
// discarded and the prior in-flight fetch is aborted.
import {
  apiOriginInfo,
} from '../../bridge/ports/projects.ts';
import type {
  CodingCatalog,
  CodingModel,
  OriginInfo,
} from '../../bridge/shapes/catalog.ts';
import type { WindowFacts } from '../window/limits.ts';

/** Session-class endpoint over the Rust proxy (spec D6). */
export const ACCOUNT_CATALOG_PATH = '/api/session';

export type CatalogStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface AccountCatalogState {
  catalog: CodingCatalog | null;
  status: CatalogStatus;
  /** Message-only failure notice; previous list kept (M7-5). */
  notice?: string;
  generation: number;
  /** `(accountHash, origin)` identity once known; never the raw account id. */
  cacheKey?: string;
  origin?: OriginInfo;
}

export interface AccountCatalogDeps {
  accountId: string;
  /** Raw payload fetcher; default = runtime request to `/api/session`. */
  fetchCatalog?: (signal: AbortSignal) => Promise<unknown>;
  /** Default = bridge `api_origin_info`. */
  fetchOriginInfo?: (accountId: string) => Promise<OriginInfo>;
  onChange?: (state: AccountCatalogState) => void;
}

export interface AccountCatalog {
  getState(): AccountCatalogState;
  getCatalog(): CodingCatalog | null;
  /** Single-flight refresh; resolves with the post-refresh state. */
  refresh(): Promise<AccountCatalogState>;
  /** Load if nothing cached yet; otherwise the cached state. */
  ensureCatalog(): Promise<AccountCatalogState>;
  /** Account switch: bump generation, abort in-flight, drop cache. */
  invalidateForAccount(accountId: string): void;
  /** WindowFacts producer: CodingModel satisfies the structural input. */
  windowFactsFor(modelId: string): WindowFacts | undefined;
}

async function defaultFetchCatalog(signal: AbortSignal): Promise<unknown> {
  // Lazy for the same Node-ESM reason as accountTurn's default transport.
  const { request: runtimeRequest } = await import('../../../runtime/request.ts');
  const response = await runtimeRequest(ACCOUNT_CATALOG_PATH, { signal });
  if (!response.ok) {
    throw new Error(`Catalog request failed (${response.status}).`);
  }
  return response.json();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Tolerant payload parser retaining whole entries (M7-1): accepts a
 * bare array, `{models, defaultModelId}` or `{session:{models,…}}`;
 * bare string ids become `{id}` with unknown tri-state fields (never
 * invented booleans). Entries without a string id are dropped.
 */
export function parseCodingCatalog(payload: unknown): CodingCatalog {
  let list: unknown[] = [];
  let defaultModelId: string | undefined;
  if (Array.isArray(payload)) {
    list = payload;
  } else if (isRecord(payload)) {
    const inner = isRecord(payload.session) ? payload.session : payload;
    if (Array.isArray(inner.models)) list = inner.models;
    if (typeof inner.defaultModelId === 'string') defaultModelId = inner.defaultModelId;
    else if (typeof payload.defaultModelId === 'string') defaultModelId = payload.defaultModelId;
  }
  const models: CodingModel[] = [];
  for (const entry of list) {
    if (typeof entry === 'string' && entry !== '') {
      models.push({ id: entry });
    } else if (isRecord(entry) && typeof entry.id === 'string' && entry.id !== '') {
      models.push({ ...entry } as unknown as CodingModel);
    }
  }
  const catalog: CodingCatalog = { models };
  if (defaultModelId !== undefined) catalog.defaultModelId = defaultModelId;
  return catalog;
}

/**
 * Account identity capture (pure helpers for the host seam): the
 * `/api/session` payload carries `user.id` (chat-ui `Session`/`User`;
 * the REST twin surfaces the same shape, optionally under `session`).
 */
export function accountIdFromSessionPayload(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const inner = isRecord(payload.session) ? payload.session : payload;
  if (isRecord(inner.user) && typeof inner.user.id === 'string' && inner.user.id !== '') return inner.user.id;
  return null;
}
/** Whether a session payload is authoritative about sign-in state. */
export function sessionPayloadHasUser(payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  const inner = isRecord(payload.session) ? payload.session : payload;
  return 'user' in inner;
}
/** Id carried by a `redchats:account-changed` event detail, when present. */
export function accountIdFromChangedEvent(detail: unknown): string | null {
  if (typeof detail === 'string' && detail !== '') return detail;
  if (!isRecord(detail)) return null;
  for (const key of ['accountId', 'account_id', 'userId', 'id']) {
    const v = detail[key];
    if (typeof v === 'string' && v !== '') return v;
  }
  return accountIdFromSessionPayload(detail);
}
/**
 * Reducer for the host capture state: an authoritative session payload
 * (has a `user` key) sets or clears (sign-out); anything else keeps
 * the current value.
 */
export function accountIdAfterSessionPayload(current: string | null, payload: unknown): string | null {
  return sessionPayloadHasUser(payload) ? accountIdFromSessionPayload(payload) : current;
}
/** Event-detail reducer: a detail id wins; no detail keeps current. */
export function accountIdAfterChangedEvent(current: string | null, detail: unknown): string | null {
  return accountIdFromChangedEvent(detail) ?? current;
}

export function windowFactsForModel(model: CodingModel | undefined): WindowFacts | undefined {
  if (model === undefined) return undefined;
  const facts: WindowFacts = {};
  if (model.codingInputTokens !== undefined) facts.codingInputTokens = model.codingInputTokens;
  if (model.maxContextWindow !== undefined) facts.maxContextWindow = model.maxContextWindow;
  if (model.contextWindow !== undefined) facts.contextWindow = model.contextWindow;
  if (model.maxOutputTokens !== undefined) facts.maxOutputTokens = model.maxOutputTokens;
  return facts;
}

export function createAccountCatalog(deps: AccountCatalogDeps): AccountCatalog {
  const fetchCatalog = deps.fetchCatalog ?? defaultFetchCatalog;
  const fetchOriginInfo =
    deps.fetchOriginInfo ?? ((id: string) => apiOriginInfo({ accountId: id }));
  let accountId = deps.accountId;
  let catalog: CodingCatalog | null = null;
  let status: CatalogStatus = 'idle';
  let notice: string | undefined;
  let generation = 0;
  let cacheKey: string | undefined;
  let origin: OriginInfo | undefined;
  let inFlight: { generation: number; controller: AbortController; promise: Promise<AccountCatalogState> } | null = null;
  const cache = new Map<string, CodingCatalog>();

  function snapshot(): AccountCatalogState {
    const state: AccountCatalogState = { catalog, status, generation };
    if (notice !== undefined) state.notice = notice;
    if (cacheKey !== undefined) state.cacheKey = cacheKey;
    if (origin !== undefined) state.origin = origin;
    return state;
  }
  function emit(): void {
    deps.onChange?.(snapshot());
  }

  async function resolveIdentity(gen: number): Promise<void> {
    try {
      const info = await fetchOriginInfo(accountId);
      if (gen !== generation) return;
      origin = info;
      cacheKey = `${info.accountHash}::${info.origin}`;
      const hit = cache.get(cacheKey);
      if (hit !== undefined && catalog === null) {
        catalog = hit;
        status = 'ready';
      }
    } catch {
      // Identity is advisory for caching: fetch proceeds uncached
      // rather than failing the catalog (D1-5 surfaces origin when known).
    }
  }

  const api: AccountCatalog = {
    getState: () => snapshot(),
    getCatalog: () => catalog,

    refresh(): Promise<AccountCatalogState> {
      if (inFlight !== null) return inFlight.promise;
      generation += 1;
      const gen = generation;
      const controller = new AbortController();
      const promise = (async (): Promise<AccountCatalogState> => {
        status = catalog === null ? 'loading' : 'ready';
        emit();
        await resolveIdentity(gen);
        if (gen !== generation) return snapshot();
        try {
          const payload = await fetchCatalog(controller.signal);
          if (gen !== generation) return snapshot(); // stale attempt discarded
          catalog = parseCodingCatalog(payload);
          notice = undefined;
          status = 'ready';
          if (cacheKey !== undefined) cache.set(cacheKey, catalog);
        } catch (error) {
          if (gen !== generation) return snapshot();
          // Stale list kept; failure notice is message-only (STR-6).
          notice =
            error instanceof Error && error.message !== ''
              ? error.message
              : 'The model catalog could not be refreshed.';
          status = catalog === null ? 'failed' : 'ready';
        } finally {
          const current = inFlight as { generation: number } | null;
          if (current !== null && current.generation === gen) inFlight = null;
        }
        emit();
        return snapshot();
      })();
      inFlight = { generation: gen, controller, promise };
      return promise;
    },

    async ensureCatalog(): Promise<AccountCatalogState> {
      if (catalog !== null) return snapshot();
      return api.refresh();
    },

    invalidateForAccount(nextAccountId: string): void {
      if (nextAccountId === accountId) return;
      accountId = nextAccountId;
      generation += 1;
      inFlight?.controller.abort();
      inFlight = null;
      catalog = null;
      cacheKey = undefined;
      origin = undefined;
      notice = undefined;
      status = 'idle';
      emit();
    },

    windowFactsFor(modelId: string): WindowFacts | undefined {
      return windowFactsForModel(catalog?.models.find((m) => m.id === modelId));
    },
  };
  return api;
}
