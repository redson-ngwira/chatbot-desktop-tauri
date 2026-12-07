// Coalescing writer (session spec D1, S2-6, S7-3/S7-4/S7-6): one
// pending entry per scope behind a per-scope chain; a superseded
// non-durable (coalesced) queued write may be skipped, a durable
// (strict) write never is. Envelope rev increments by 1 on each
// successful save; a writer whose known rev is behind the stored rev
// is rejected as stale and reloads. A failed write stays pending and
// same-session loads serve the in-memory snapshot; a failed strict
// write rejects so the gated action blocks (G-61). Clear queues
// behind saves and loses to a later save. No cross-window locking.

import type { HistoriesEnvelope, TaskRecord } from '../record/schema.ts';
import type {
  HistoriesAdapter,
  ScopeRef,
} from './indexedAdapter.ts';
import { historiesScopeKey } from './indexedAdapter.ts';

export type { ScopeRef };
export type DurabilityTier = 'strict' | 'coalesced';

export interface ScopeSnapshot {
  activeId: string | null;
  tasks: TaskRecord[];
}

export interface SaveOutcome {
  status: 'saved' | 'superseded';
  rev: number;
}

export class StaleRevisionError extends Error {
  constructor() {
    super('Stored task history is newer than this writer; reload required.');
    this.name = 'StaleRevisionError';
  }
}

export class StorageWriteError extends Error {
  constructor() {
    super('Saving task history failed. Retry the save to continue.');
    this.name = 'StorageWriteError';
  }
}

type Entry =
  | {
      kind: 'save';
      snapshot: ScopeSnapshot;
      tier: DurabilityTier;
      resolve: (outcome: SaveOutcome) => void;
      reject: (error: Error) => void;
    }
  | {
      kind: 'clear' | 'barrier';
      resolve: () => void;
      reject: (error: Error) => void;
    };

interface ScopeState {
  queue: Entry[];
  running: boolean;
  rev: number;
  memory: HistoriesEnvelope | null;
  failed: ScopeSnapshot | null;
}

function cloneEnvelope(envelope: HistoriesEnvelope): HistoriesEnvelope {
  return JSON.parse(JSON.stringify(envelope)) as HistoriesEnvelope;
}

function storedRev(raw: unknown): number {
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const rev = (raw as Record<string, unknown>).rev;
    if (typeof rev === 'number' && Number.isFinite(rev) && rev >= 0) {
      return Math.floor(rev);
    }
  }
  return 0;
}

export interface CoalescingWriter {
  load(ref: ScopeRef): Promise<HistoriesEnvelope | null>;
  save(
    ref: ScopeRef,
    snapshot: ScopeSnapshot,
    tier: DurabilityTier,
  ): Promise<SaveOutcome>;
  /** Barrier: retry a failed pending write, then drain the queue. */
  flush(ref: ScopeRef): Promise<void>;
  clear(ref: ScopeRef): Promise<void>;
  pendingSnapshot(ref: ScopeRef): HistoriesEnvelope | null;
  knownRev(ref: ScopeRef): number;
}

export function createCoalescingWriter(
  adapter: HistoriesAdapter,
): CoalescingWriter {
  const scopes = new Map<string, ScopeState>();

  function stateFor(ref: ScopeRef): ScopeState {
    const key = historiesScopeKey(ref.accountId, ref.root);
    let state = scopes.get(key);
    if (state === undefined) {
      state = { queue: [], running: false, rev: 0, memory: null, failed: null };
      scopes.set(key, state);
    }
    return state;
  }

  async function writeEntry(
    ref: ScopeRef,
    state: ScopeState,
    entry: Extract<Entry, { kind: 'save' }>,
  ): Promise<void> {
    try {
      const stored = storedRev(await adapter.loadRaw(ref));
      if (stored > state.rev) {
        const loaded = await adapter.loadScope(ref);
        if (loaded.envelope !== null) {
          state.memory = loaded.envelope;
          state.rev = loaded.envelope.rev;
        }
        entry.reject(new StaleRevisionError());
        return;
      }
      const envelope: HistoriesEnvelope = {
        activeId: entry.snapshot.activeId,
        tasks: entry.snapshot.tasks,
        rev: state.rev + 1,
      };
      state.memory = envelope;
      await adapter.saveScope(ref, envelope);
      state.rev = envelope.rev;
      state.failed = null;
      entry.resolve({ status: 'saved', rev: envelope.rev });
    } catch {
      // Same-session loads keep serving the in-memory snapshot; the
      // failed snapshot stays pending for a later flush/retry.
      state.failed = entry.snapshot;
      entry.reject(new StorageWriteError());
    }
  }

  async function pump(ref: ScopeRef, state: ScopeState): Promise<void> {
    while (state.queue.length > 0) {
      const entry = state.queue.shift() as Entry;
      if (entry.kind === 'save') {
        await writeEntry(ref, state, entry);
      } else if (entry.kind === 'clear') {
        try {
          await adapter.clearScope(ref);
          state.rev = 0;
          state.memory = null;
          state.failed = null;
          entry.resolve();
        } catch {
          entry.reject(new StorageWriteError());
        }
      } else {
        entry.resolve();
      }
    }
    state.running = false;
  }

  function kick(ref: ScopeRef, state: ScopeState): void {
    if (state.running) return;
    state.running = true;
    void pump(ref, state);
  }

  function dropQueuedCoalesced(state: ScopeState): void {
    state.queue = state.queue.filter((entry) => {
      if (entry.kind === 'save' && entry.tier === 'coalesced') {
        entry.resolve({ status: 'superseded', rev: state.rev });
        return false;
      }
      return true;
    });
  }

  const writer: CoalescingWriter = {
    async load(ref: ScopeRef): Promise<HistoriesEnvelope | null> {
      const state = stateFor(ref);
      if (state.memory !== null) return cloneEnvelope(state.memory);
      const loaded = await adapter.loadScope(ref);
      if (loaded.envelope !== null) {
        state.memory = loaded.envelope;
        state.rev = loaded.envelope.rev;
        return cloneEnvelope(loaded.envelope);
      }
      return null;
    },

    save(
      ref: ScopeRef,
      snapshot: ScopeSnapshot,
      tier: DurabilityTier,
    ): Promise<SaveOutcome> {
      const state = stateFor(ref);
      // A newer save supersedes queued non-durable writes; strict
      // writes themselves are never skipped or dropped.
      dropQueuedCoalesced(state);
      return new Promise<SaveOutcome>((resolve, reject) => {
        state.queue.push({ kind: 'save', snapshot, tier, resolve, reject });
        kick(ref, state);
      });
    },

    async flush(ref: ScopeRef): Promise<void> {
      const state = stateFor(ref);
      if (state.failed !== null) {
        const snapshot = state.failed;
        state.failed = null;
        await writer.save(ref, snapshot, 'strict');
      }
      const stateNow = stateFor(ref);
      await new Promise<void>((resolve, reject) => {
        stateNow.queue.push({ kind: 'barrier', resolve, reject });
        kick(ref, stateNow);
      });
    },

    clear(ref: ScopeRef): Promise<void> {
      const state = stateFor(ref);
      return new Promise<void>((resolve, reject) => {
        // Queues behind pending saves (§D1 clear ordering).
        state.queue.push({ kind: 'clear', resolve, reject });
        kick(ref, state);
      });
    },

    pendingSnapshot(ref: ScopeRef): HistoriesEnvelope | null {
      const state = scopes.get(historiesScopeKey(ref.accountId, ref.root));
      if (state === undefined || state.memory === null) return null;
      return cloneEnvelope(state.memory);
    },

    knownRev(ref: ScopeRef): number {
      const state = scopes.get(historiesScopeKey(ref.accountId, ref.root));
      return state?.rev ?? 0;
    },
  };
  return writer;
}
