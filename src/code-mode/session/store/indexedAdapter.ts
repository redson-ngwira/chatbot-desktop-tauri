// Persistence adapter (session spec D1, S2-21, S7-6): IndexedDB
// `redchats-desktop-code` / `histories` under the frozen scope key,
// legacy localStorage read-through (IDB wins; legacy removed only on
// the next successful save after a verified copy, never by a read),
// lazy materialization (absent scope performs no write), clear
// ordering, and the read-only task-content query. The backend is an
// injectable iface so node tests run a fake IDB with no new dep.

import {
  validateEnvelope,
  type HistoriesEnvelope,
} from '../record/schema.ts';

export const HISTORIES_DB = 'redchats-desktop-code';
export const HISTORIES_STORE = 'histories';
export const SCOPE_PREFIX = 'redchats:code-tasks:v1:';

export interface ScopeRef {
  accountId: string;
  root: string;
}

/** Frozen scope key: prefix + JSON.stringify([accountId, root]). */
export function historiesScopeKey(accountId: string, root: string): string {
  return `${SCOPE_PREFIX}${JSON.stringify([accountId, root])}`;
}

export interface HistoriesBackend {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface LegacyStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface LoadedScope {
  envelope: HistoriesEnvelope | null;
  rejected: { id: string | null; issues: string[] }[];
  issues: string[];
  source: 'indexeddb' | 'legacy' | null;
}

export const CONTENT_QUERY_DEFAULT_MAX_TASKS = 200;
export const CONTENT_QUERY_DEFAULT_MAX_MATCHES_PER_TASK = 20;

export interface ContentMatch {
  taskId: string;
  turnIndex: number;
  role: string;
  excerpt: string;
}

export interface ContentQueryResult {
  matches: ContentMatch[];
  scannedTasks: number;
  omittedTasks: number;
  scannedTurns: number;
  omittedMatches: number;
}

export interface ContentQueryOptions {
  maxTasks?: number;
  maxMatchesPerTask?: number;
}

export interface HistoriesAdapter {
  loadScope(ref: ScopeRef): Promise<LoadedScope>;
  loadRaw(ref: ScopeRef): Promise<unknown>;
  saveScope(ref: ScopeRef, envelope: HistoriesEnvelope): Promise<void>;
  clearScope(ref: ScopeRef): Promise<void>;
  queryTaskContent(
    ref: ScopeRef,
    query: string,
    opts?: ContentQueryOptions,
  ): Promise<ContentQueryResult>;
  backend: HistoriesBackend;
}

function excerptAround(content: string, at: number): string {
  const start = Math.max(0, at - 40);
  const end = Math.min(content.length, at + 80);
  return content.slice(start, end);
}

export function createHistoriesAdapter(
  backend: HistoriesBackend,
  legacy?: LegacyStorage,
): HistoriesAdapter {
  /** Scopes whose legacy copy was copied into IDB and awaits cleanup. */
  const copiedLegacy = new Set<string>();

  async function loadRaw(ref: ScopeRef): Promise<unknown> {
    return backend.get(historiesScopeKey(ref.accountId, ref.root));
  }

  async function loadScope(ref: ScopeRef): Promise<LoadedScope> {
    const key = historiesScopeKey(ref.accountId, ref.root);
    const raw = await backend.get(key);
    if (raw !== undefined && raw !== null) {
      const validated = validateEnvelope(raw);
      return {
        envelope: validated.envelope,
        rejected: validated.rejected,
        issues: validated.issues,
        source: 'indexeddb',
      };
    }
    if (legacy !== undefined) {
      const legacyRaw = legacy.getItem(key);
      if (legacyRaw !== null) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(legacyRaw);
        } catch {
          return {
            envelope: null,
            rejected: [],
            issues: ['legacy value is not valid JSON'],
            source: 'legacy',
          };
        }
        const validated = validateEnvelope(parsed);
        if (validated.envelope !== null) {
          // Best-effort copy; the legacy copy stays in place either way.
          try {
            await backend.put(key, validated.envelope);
            copiedLegacy.add(key);
          } catch {
            // Read still succeeds from the legacy copy; next save retries.
          }
        }
        return {
          envelope: validated.envelope,
          rejected: validated.rejected,
          issues: validated.issues,
          source: 'legacy',
        };
      }
    }
    // Absent scope: no write (lazy materialization, S7-6).
    return { envelope: null, rejected: [], issues: [], source: null };
  }

  async function saveScope(
    ref: ScopeRef,
    envelope: HistoriesEnvelope,
  ): Promise<void> {
    const key = historiesScopeKey(ref.accountId, ref.root);
    await backend.put(key, envelope);
    if (copiedLegacy.has(key)) {
      copiedLegacy.delete(key);
      legacy?.removeItem(key);
    }
  }

  async function clearScope(ref: ScopeRef): Promise<void> {
    const key = historiesScopeKey(ref.accountId, ref.root);
    copiedLegacy.delete(key);
    await backend.delete(key);
    legacy?.removeItem(key);
  }

  async function queryTaskContent(
    ref: ScopeRef,
    query: string,
    opts: ContentQueryOptions = {},
  ): Promise<ContentQueryResult> {
    const result: ContentQueryResult = {
      matches: [],
      scannedTasks: 0,
      omittedTasks: 0,
      scannedTurns: 0,
      omittedMatches: 0,
    };
    const needle = query.toLowerCase();
    if (needle === '') return result;
    const raw = await backend.get(historiesScopeKey(ref.accountId, ref.root));
    if (raw === undefined || raw === null) return result;
    const validated = validateEnvelope(raw);
    const tasks = validated.envelope?.tasks ?? [];
    const maxTasks = opts.maxTasks ?? CONTENT_QUERY_DEFAULT_MAX_TASKS;
    const maxMatches =
      opts.maxMatchesPerTask ?? CONTENT_QUERY_DEFAULT_MAX_MATCHES_PER_TASK;
    for (const [taskIndex, task] of tasks.entries()) {
      if (taskIndex >= maxTasks) {
        result.omittedTasks = tasks.length - maxTasks;
        break;
      }
      result.scannedTasks += 1;
      let taskMatches = 0;
      task.turns.forEach((turn, turnIndex) => {
        result.scannedTurns += 1;
        const haystacks = [
          turn.content,
          ...(turn.calls ?? []).map((call) => `${call.name} ${call.arguments}`),
        ];
        const at = haystacks
          .map((text) => text.toLowerCase().indexOf(needle))
          .find((index) => index >= 0);
        if (at === undefined) return;
        if (taskMatches >= maxMatches) {
          result.omittedMatches += 1;
          return;
        }
        taskMatches += 1;
        result.matches.push({
          taskId: task.id,
          turnIndex,
          role: turn.role,
          excerpt: excerptAround(turn.content, Math.min(at, turn.content.length)),
        });
      });
    }
    return result;
  }

  return { loadScope, loadRaw, saveScope, clearScope, queryTaskContent, backend };
}

/** Real IndexedDB backend for the app shell (tests inject a fake). */
export function createBrowserHistoriesBackend(): HistoriesBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;
  function open(): Promise<IDBDatabase> {
    if (dbPromise === null) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(HISTORIES_DB, 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore(HISTORIES_STORE);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return dbPromise;
  }
  function requestAsPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return {
    async get(key: string): Promise<unknown> {
      const db = await open();
      const tx = db.transaction(HISTORIES_STORE, 'readonly');
      const store = tx.objectStore(HISTORIES_STORE);
      return requestAsPromise(store.get(key));
    },
    async put(key: string, value: unknown): Promise<void> {
      const db = await open();
      const tx = db.transaction(HISTORIES_STORE, 'readwrite');
      tx.objectStore(HISTORIES_STORE).put(value, key);
      return new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
    async delete(key: string): Promise<void> {
      const db = await open();
      const tx = db.transaction(HISTORIES_STORE, 'readwrite');
      tx.objectStore(HISTORIES_STORE).delete(key);
      return new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
