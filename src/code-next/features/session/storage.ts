/**
 * Persistence for Code task histories (rewrite slice, fresh implementation).
 *
 * Frozen contract (docs/code-rewrite-p0.md, "Persistence"):
 * - IndexedDB database `redchats-desktop-code`, object store `histories`, version 1.
 * - Scope keys are `redchats:code-tasks:v1:` + JSON.stringify([accountId, root]),
 *   so records written by the previous tree keep loading unchanged.
 * - A record missing from IndexedDB falls back to the legacy localStorage entry
 *   under the same scope key; a valid legacy record is copied into IndexedDB on
 *   read (best effort) and the legacy copy is left in place for older installs.
 *
 * This module owns storage only: no domain reconciliation (pending approvals,
 * interrupted turns, checkpoint validation) is done here; records are validated
 * for the core task shape and otherwise preserved verbatim.
 *
 * IndexedDB being unavailable (no `indexedDB` global, private-mode denial, ...)
 * is handled without throwing on read: loads fall back to localStorage / an
 * empty history, and a failed in-memory write is served back to same-session
 * loads until a later save succeeds.
 */

export const CODE_TASK_HISTORY_DATABASE = 'redchats-desktop-code';
export const CODE_TASK_HISTORY_STORE = 'histories';
export const CODE_TASK_HISTORY_SCOPE_PREFIX = 'redchats:code-tasks:v1:';

const DATABASE_VERSION = 1;
const CORRUPT_HISTORY_MESSAGE = 'Saved coding tasks could not be read.';

/* ------------------------------------------------------------------ types */

/** Stored tool-call shape (mirrors the bridge `ToolCall` type). */
export interface CodeTaskToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** Stored conversation turn (mirrors the bridge `Turn` type). */
export interface CodeTaskTurn {
  role: string;
  content: string;
  calls?: CodeTaskToolCall[];
  toolId?: string;
  failed?: boolean;
  trace?: {
    state: 'failed' | 'skipped' | 'interrupted' | 'succeeded';
    durationMs?: number;
  };
}

export type CodeTaskMode = 'ask' | 'plan' | 'build';

export interface CodePlanRecord {
  text: string;
  approved: boolean;
}

export interface PendingApprovalRecord {
  callId: string;
  directory: string;
}

export interface ContextSynthesisRecord {
  through: number;
  text: string;
}

export interface ContextCheckpointRecord {
  version: 1;
  through: number;
  text: string;
  synthesis?: ContextSynthesisRecord;
}

/**
 * One persisted coding task. Field-for-field the previous tree's task record,
 * plus an optional `title`: legacy records omit it (a title is normally
 * derived from the first user turn or the draft by the session/UI layer), and
 * code that wrote one has it preserved verbatim.
 */
export interface CodeTaskRecord {
  id: string;
  draft: string;
  model: string;
  turns: CodeTaskTurn[];
  updatedAt: number;
  contextPaths?: string[];
  checkpoint?: ContextCheckpointRecord;
  excludeInstructions?: boolean;
  pendingApproval?: PendingApprovalRecord;
  queuedPrompt?: string;
  mode?: CodeTaskMode;
  plan?: CodePlanRecord;
  title?: string;
}

/** The value stored under one scope key: the set of tasks for a project. */
export interface TaskHistoryRecord {
  activeId: string;
  tasks: CodeTaskRecord[];
}

/** Aliases using the previous tree's names, for adapters during cutover. */
export type TaskHistory = TaskHistoryRecord;
export type CodeTask = CodeTaskRecord;
export type ToolCallRecord = CodeTaskToolCall;
export type TurnRecord = CodeTaskTurn;

/* ------------------------------------------------------------------ scope */

/**
 * Storage scope for one (account, project root) pair. Returns '' when either
 * part is missing, which callers treat as "no project open" (loads return an
 * empty history and writes/clears become no-ops).
 */
export function taskScope(accountId: string, root: string): string {
  return accountId && root
    ? CODE_TASK_HISTORY_SCOPE_PREFIX + JSON.stringify([accountId, root])
    : '';
}

/** A fresh empty history (never a shared, mutable singleton). */
export function emptyTaskHistory(): TaskHistoryRecord {
  return { activeId: '', tasks: [] };
}

/* -------------------------------------------------------------- validation */

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Core shape check matching the previous tree's persisted-task acceptance:
 * required string/number fields, bounded string context paths, and turns
 * whose calls carry string id/name/arguments. Optional fields (checkpoint,
 * plan, mode, pendingApproval, queuedPrompt, title, trace, ...) are not
 * second-guessed here and are preserved exactly as stored.
 */
function isStoredTask(value: unknown): value is CodeTaskRecord {
  if (!isRecordObject(value)) return false;
  const task = value as Partial<CodeTaskRecord>;
  return (
    typeof task.id === 'string' &&
    typeof task.draft === 'string' &&
    typeof task.model === 'string' &&
    typeof task.updatedAt === 'number' &&
    (task.contextPaths === undefined ||
      (Array.isArray(task.contextPaths) &&
        task.contextPaths.length <= 4 &&
        task.contextPaths.every((path) => typeof path === 'string'))) &&
    (task.excludeInstructions === undefined || typeof task.excludeInstructions === 'boolean') &&
    Array.isArray(task.turns) &&
    task.turns.every(
      (turn) =>
        isRecordObject(turn) &&
        typeof turn.role === 'string' &&
        typeof turn.content === 'string' &&
        (turn.calls === undefined ||
          (Array.isArray(turn.calls) &&
            turn.calls.every(
              (call) =>
                isRecordObject(call) &&
                typeof call.id === 'string' &&
                typeof call.name === 'string' &&
                typeof call.arguments === 'string',
            ))),
    )
  );
}

/**
 * Validate an untrusted stored value into a typed record, normalizing only
 * `activeId` (fall back to the first task) as the previous reader did.
 * Throws when the stored value is not a readable task history.
 */
function toTaskHistoryRecord(value: unknown): TaskHistoryRecord {
  if (!isRecordObject(value) || !Array.isArray(value.tasks) || !value.tasks.every(isStoredTask)) {
    throw new Error(CORRUPT_HISTORY_MESSAGE);
  }
  const tasks = value.tasks as CodeTaskRecord[];
  const activeId = tasks.find((task) => task.id === value.activeId)?.id ?? tasks[0]?.id ?? '';
  return { activeId, tasks };
}

/* ---------------------------------------------------------- IndexedDB core */

function hasIndexedDB(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

let databasePromise: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  if (!hasIndexedDB()) {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(CODE_TASK_HISTORY_DATABASE, DATABASE_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Could not open coding task storage.'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CODE_TASK_HISTORY_STORE)) {
        db.createObjectStore(CODE_TASK_HISTORY_STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = undefined;
      };
      db.onclose = () => {
        databasePromise = undefined;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open coding task storage.'));
  });
  databasePromise = promise;
  // A failed open must not poison later calls in this session.
  void promise.catch(() => {
    if (databasePromise === promise) databasePromise = undefined;
  });
  return promise;
}

async function runInStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  durability?: IDBTransactionDurability,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let request: IDBRequest<T>;
    let tx: IDBTransaction;
    try {
      tx = durability === undefined
        ? db.transaction(CODE_TASK_HISTORY_STORE, mode)
        : db.transaction(CODE_TASK_HISTORY_STORE, mode, { durability });
      request = operation(tx.objectStore(CODE_TASK_HISTORY_STORE));
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Could not access coding task storage.'));
      return;
    }
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error ?? request.error ?? new Error('Could not access coding task storage.'));
    tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Could not access coding task storage.'));
  });
}

function putRecord(scope: string, history: TaskHistoryRecord, durable: boolean): Promise<void> {
  return runInStore('readwrite', (store) => store.put(history, scope), durable ? 'strict' : 'default')
    .then(() => undefined);
}

function deleteRecord(scope: string): Promise<void> {
  return runInStore('readwrite', (store) => store.delete(scope)).then(() => undefined);
}

function getRecord(scope: string): Promise<TaskHistoryRecord | undefined> {
  return runInStore<TaskHistoryRecord | undefined>('readonly', (store) => store.get(scope));
}

/* ------------------------------------------------------------ localStorage */

function readLegacyText(scope: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(scope);
  } catch {
    return null;
  }
}

function removeLegacyText(scope: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(scope);
  } catch {
    // Storage may be denied (private mode, quota, policy); nothing to clean up.
  }
}

/* ------------------------------------------------------- serialized writes */

/**
 * At most one pending entry per scope. Writes queue behind the previous
 * entry for the scope; a non-durable save that has been superseded by a
 * newer save/clear before it started is skipped, while a durable save is
 * always written. A failed write deliberately stays pending so that loads
 * return the in-memory snapshot (the next successful save replaces it) —
 * the same recovery behavior the previous tree relied on.
 */
interface PendingWrite {
  kind: 'save' | 'clear';
  history?: TaskHistoryRecord;
  durable: boolean;
  completion: Promise<void>;
}

const pendingWrites = new Map<string, PendingWrite>();

function cancelledChain(scope: string): Promise<void> {
  return pendingWrites.get(scope)?.completion.catch(() => undefined) ?? Promise.resolve();
}

/* -------------------------------------------------------------- public API */

/**
 * Load the history for `scope`.
 *
 * - Returns the latest pending (not yet durably written) snapshot when one
 *   exists, so same-session work is never hidden by a failed write.
 * - Otherwise reads IndexedDB; on a miss, falls back to the legacy
 *   localStorage entry, validates it, and best-effort copies it into
 *   IndexedDB (leaving the legacy entry intact).
 * - Returns an empty history for an empty scope, a missing record, or when
 *   IndexedDB is unavailable and no legacy entry exists.
 * - Throws `Saved coding tasks could not be read.` for a stored record that
 *   fails validation, leaving the stored data untouched.
 */
export async function loadTaskHistory(scope: string): Promise<TaskHistoryRecord> {
  if (!scope) return emptyTaskHistory();

  let pending = pendingWrites.get(scope);
  while (pending) {
    await pending.completion.catch(() => undefined);
    const latest = pendingWrites.get(scope);
    if (latest === pending) {
      // The entry is still pending, so its write failed: serve the snapshot.
      if (pending.kind === 'save' && pending.history) return pending.history;
      break; // A failed clear: fall through and read what is actually stored.
    }
    pending = latest;
  }

  if (hasIndexedDB()) {
    const stored = await getRecord(scope);
    if (stored !== undefined) return toTaskHistoryRecord(stored);
  }

  // IndexedDB miss (or unavailable): legacy localStorage read-through.
  const legacyText = readLegacyText(scope);
  if (legacyText === null) return emptyTaskHistory();

  let legacy: unknown;
  try {
    legacy = JSON.parse(legacyText) as unknown;
  } catch {
    throw new Error(CORRUPT_HISTORY_MESSAGE);
  }
  const history = toTaskHistoryRecord(legacy);

  // Migration copy into IndexedDB, best effort: a newer pending write wins,
  // and a failed copy still returns the legacy history (retried next load).
  if (hasIndexedDB() && !pendingWrites.has(scope)) {
    try {
      await putRecord(scope, history, false);
    } catch {
      // Leave the legacy copy as the source of truth for now.
    }
  }
  return history;
}

/**
 * Save `history` under `scope`, serialized behind any earlier write for the
 * same scope. Pass `durable` for writes the caller must not lose (stored
 * with strict IndexedDB durability and never coalesced away). Rejects when
 * the record could not be persisted; the snapshot stays pending in memory
 * and is returned by loads until a later save succeeds. An empty scope is
 * a no-op.
 */
export function saveTaskHistory(
  scope: string,
  history: TaskHistoryRecord,
  durable = false,
): Promise<void> {
  if (!scope) return Promise.resolve();

  const entry: PendingWrite = { kind: 'save', history, durable, completion: Promise.resolve() };
  const completion = cancelledChain(scope).then(async () => {
    const superseded = pendingWrites.get(scope) !== entry;
    // An updated snapshot (or a clear) supersedes a queued ordinary write
    // that has not started yet; durable writes are never skipped.
    if (superseded && !entry.durable) return;
    await putRecord(scope, history, durable);
    if (pendingWrites.get(scope) === entry) pendingWrites.delete(scope);
  });
  entry.completion = completion;
  pendingWrites.set(scope, entry);
  return completion;
}

/**
 * Clear any history stored under `scope`: queued behind earlier writes for
 * the scope, removes the IndexedDB record and the legacy localStorage entry
 * (so a cleared history cannot resurrect through migration), and drops the
 * pending snapshot. A later save for the scope wins over an earlier clear.
 * An empty scope is a no-op. Rejects when the IndexedDB delete fails and
 * IndexedDB is available; when IndexedDB itself is unavailable, clearing
 * the legacy entry is enough.
 */
export function clearTaskHistory(scope: string): Promise<void> {
  if (!scope) return Promise.resolve();

  const entry: PendingWrite = { kind: 'clear', durable: false, completion: Promise.resolve() };
  const completion = cancelledChain(scope).then(async () => {
    if (pendingWrites.get(scope) !== entry) return; // Superseded by a later save.
    if (hasIndexedDB()) await deleteRecord(scope);
    removeLegacyText(scope);
    if (pendingWrites.get(scope) === entry) pendingWrites.delete(scope);
  });
  entry.completion = completion;
  pendingWrites.set(scope, entry);
  return completion;
}
