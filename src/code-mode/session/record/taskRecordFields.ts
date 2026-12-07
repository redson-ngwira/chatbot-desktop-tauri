// Ordered-queue record fields (S2-15) + legacy single-slot migration.
// Canonical list: queuedPrompts[] stable-id items; queuedPrompt mirrors
// item 0 for legacy consumers (single-slot behaviours preserved). Pure
// transforms only; persistence stays with the coalescing writer. This
// module imports types only from schema.ts (schema re-exports these
// names for existing callers) so the runtime graph stays acyclic.
import type { DeliveryPhase, QueuedPrompt, QueuedPromptItem, TaskRecord } from './schema.ts';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Legacy single slot parse (string tolerated, pre-deliveryPhase). */
export function legacyQueuedPromptOf(task: TaskRecord): QueuedPrompt | null {
  const raw: unknown = task.queuedPrompt;
  if (typeof raw === 'string') return raw === '' ? null : { text: raw, deliveryPhase: 'currentTurn' };
  if (isPlainObject(raw) && typeof raw.text === 'string') {
    return { text: raw.text, deliveryPhase: raw.deliveryPhase === 'nextTurn' ? 'nextTurn' : 'currentTurn' };
  }
  return null;
}

/** Valid list entries only (dropped count reported for load issues). */
export function scanQueuedList(task: TaskRecord): { items: QueuedPromptItem[]; dropped: number } {
  const raw: unknown = task.queuedPrompts;
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const items: QueuedPromptItem[] = []; const seen = new Set<string>(); let dropped = 0;
  raw.forEach((entry, i) => {
    if (!isPlainObject(entry) || typeof entry.text !== 'string' || entry.text === '') { dropped += 1; return; }
    let id = typeof entry.id === 'string' && entry.id !== '' ? entry.id : `q-${task.id}-${i + 1}`;
    if (seen.has(id) && typeof entry.id === 'string') { dropped += 1; return; }
    while (seen.has(id)) id = `${id}-x`;
    seen.add(id);
    items.push({ id, text: entry.text, deliveryPhase: entry.deliveryPhase === 'nextTurn' ? 'nextTurn' : 'currentTurn' });
  });
  return { items, dropped };
}

/**
 * Canonical ordered queue: a present list (even empty) wins; the
 * legacy single slot migrates only when the list field is absent.
 */
export function queuedPromptsOf(task: TaskRecord): QueuedPromptItem[] {
  if (Array.isArray(task.queuedPrompts)) return scanQueuedList(task).items;
  const legacy = legacyQueuedPromptOf(task);
  if (legacy === null) return [];
  const raw: unknown = task.queuedPrompt;
  const id = isPlainObject(raw) && typeof raw.id === 'string' && raw.id !== '' ? raw.id : `legacy:${task.id}`;
  return [{ id, text: legacy.text, deliveryPhase: legacy.deliveryPhase ?? 'currentTurn' }];
}

/** Write the canonical list; queuedPrompt mirrors item 0 (legacy shape). */
export function withQueuedPrompts(task: TaskRecord, items: readonly QueuedPromptItem[]): TaskRecord {
  const next: TaskRecord = { ...task };
  if (items.length === 0) { delete next.queuedPrompts; delete next.queuedPrompt; return next; }
  next.queuedPrompts = items.map((item) => ({ ...item }));
  next.queuedPrompt = { text: items[0].text, deliveryPhase: items[0].deliveryPhase };
  return next;
}

/** Deterministic pure mint (no clock/random): unique within the task. */
export function mintQueuedPromptId(task: TaskRecord, items: readonly QueuedPromptItem[]): string {
  let n = items.length + 1; let id = `q-${task.id}-${n}`;
  while (items.some((item) => item.id === id)) { n += 1; id = `q-${task.id}-${n}`; }
  return id;
}

// Queue admission ops (pure): `rejected-to-end-of-turn` is conversation-
// derived presentation (C-13), NOT session state. Empty text or a
// duplicate explicit id is a no-op (stable-id integrity).
export interface QueueEnqueueOptions { id?: string; deliveryPhase?: DeliveryPhase; newId?: () => string }
function queueItemId(task: TaskRecord, items: readonly QueuedPromptItem[], opts: QueueEnqueueOptions): string | null {
  const id = opts.id ?? opts.newId?.() ?? mintQueuedPromptId(task, items);
  return id === '' || items.some((item) => item.id === id) ? null : id;
}
/** Append a parked (nextTurn) item; caller overrides phase for steer class. */
export function enqueueQueuedPrompt(task: TaskRecord, text: string, opts: QueueEnqueueOptions = {}): TaskRecord {
  if (text === '') return task;
  const items = queuedPromptsOf(task); const id = queueItemId(task, items, opts);
  if (id === null) return task;
  return withQueuedPrompts(task, [...items, { id, text, deliveryPhase: opts.deliveryPhase ?? 'nextTurn' }]);
}
/** Steer: currentTurn item after currentTurn peers, before parked items. */
export function steerQueuedPrompt(task: TaskRecord, text: string, opts: QueueEnqueueOptions = {}): TaskRecord {
  if (text === '') return task;
  const items = queuedPromptsOf(task); const id = queueItemId(task, items, opts);
  if (id === null) return task;
  const at = items.findIndex((item) => item.deliveryPhase === 'nextTurn');
  const next = [...items]; next.splice(at < 0 ? next.length : at, 0, { id, text, deliveryPhase: 'currentTurn' });
  return withQueuedPrompts(task, next);
}
export function deferAllQueuedPromptsToNextTurn(task: TaskRecord): TaskRecord {
  const items = queuedPromptsOf(task);
  return items.some((item) => item.deliveryPhase === 'currentTurn')
    ? withQueuedPrompts(task, items.map((item) => ({ ...item, deliveryPhase: 'nextTurn' as DeliveryPhase })))
    : task;
}
/** Legacy single-slot defer (S2-2): flips undelivered currentTurn items. */
export function deferQueuedPromptToNextTurn(task: TaskRecord): TaskRecord { return deferAllQueuedPromptsToNextTurn(task); }
export function clearQueuedPrompt(task: TaskRecord): TaskRecord { return withQueuedPrompts(task, []); }
export function removeQueuedPrompt(task: TaskRecord, id: string): TaskRecord {
  const items = queuedPromptsOf(task);
  return items.some((item) => item.id === id) ? withQueuedPrompts(task, items.filter((item) => item.id !== id)) : task;
}
/** Edit-back pop (C-13): removes the item and returns it for the draft. */
export function popQueuedPrompt(task: TaskRecord, id: string): { task: TaskRecord; item: QueuedPromptItem | null } {
  const item = queuedPromptsOf(task).find((entry) => entry.id === id) ?? null;
  return { task: item === null ? task : removeQueuedPrompt(task, id), item };
}
/** Inline edit; empty text removes the item, id/phase preserved otherwise. */
export function editQueuedPrompt(task: TaskRecord, id: string, text: string): TaskRecord {
  if (text === '') return removeQueuedPrompt(task, id);
  return withQueuedPrompts(task, queuedPromptsOf(task).map((item) => (item.id === id ? { ...item, text } : item)));
}
export function moveQueuedPrompt(task: TaskRecord, id: string, toIndex: number): TaskRecord {
  const items = [...queuedPromptsOf(task)]; const from = items.findIndex((item) => item.id === id);
  if (from < 0) return task;
  const [item] = items.splice(from, 1); items.splice(Math.max(0, Math.min(toIndex, items.length)), 0, item);
  return withQueuedPrompts(task, items);
}
/** Reorder by id list; unlisted items keep relative order at the end. */
export function reorderQueuedPrompts(task: TaskRecord, orderedIds: readonly string[]): TaskRecord {
  const items = queuedPromptsOf(task); const byId = new Map(items.map((item) => [item.id, item]));
  const head = orderedIds.flatMap((id) => byId.get(id) ?? []);
  return withQueuedPrompts(task, [...head, ...items.filter((item) => !orderedIds.includes(item.id))]);
}
/** Promote one item to the head as currentTurn (drains at next boundary). */
export function promoteQueuedPrompt(task: TaskRecord, id: string): TaskRecord {
  const items = queuedPromptsOf(task); const item = items.find((entry) => entry.id === id);
  return item === undefined ? task : withQueuedPrompts(task, [{ ...item, deliveryPhase: 'currentTurn' }, ...items.filter((entry) => entry.id !== id)]);
}
/** Continue activation: every parked item becomes currentTurn, order kept. */
export function promoteAllQueuedPrompts(task: TaskRecord): TaskRecord {
  return withQueuedPrompts(task, queuedPromptsOf(task).map((item) => ({ ...item, deliveryPhase: 'currentTurn' as DeliveryPhase })));
}
/** Remove and return the first currentTurn item (rounds step-boundary drain). */
export function takeNextCurrentQueuedPrompt(task: TaskRecord): { task: TaskRecord; item: QueuedPromptItem | null } {
  const items = queuedPromptsOf(task); const item = items.find((entry) => entry.deliveryPhase === 'currentTurn') ?? null;
  return { task: item === null ? task : withQueuedPrompts(task, items.filter((entry) => entry.id !== item.id)), item };
}
