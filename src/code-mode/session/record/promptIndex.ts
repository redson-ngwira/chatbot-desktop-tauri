// Pooled submitted-prompt index (S2-16; conversation C-21 consumer).
// Derived, rebuildable scan over submitted user prompts across tasks in
// the active scope. Persisted only as derived state under a derived
// key in the same scope — never a second writer to canonical records;
// schema mismatch discards it and callers rebuild from records.
import { deriveTaskTitle, type TaskRecord } from './schema.ts';

export const PROMPT_INDEX_VERSION = 1;
export const PROMPT_INDEX_DEFAULT_LIMIT = 50;

/** One submitted prompt. taskTitle/turnIndex are additive C-21 fields. */
export interface PromptIndexEntry {
  text: string; taskId: string; taskTitle: string;
  turnRef: string; turnIndex: number; submittedAt?: number;
}
export interface PromptIndex { version: number; entries: PromptIndexEntry[] }

/** Trace states that are system-injected user turns, never submitted. */
const INJECTED_TRACE_STATES = new Set(['job-notice', 'subagent-result', 'instruction-delta']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Build the canonical scan-order index (task order, then turn order). */
export function buildPromptIndex(tasks: readonly TaskRecord[]): PromptIndex {
  const entries: PromptIndexEntry[] = [];
  for (const task of tasks) {
    const taskTitle = deriveTaskTitle(task);
    task.turns.forEach((turn, turnIndex) => {
      if (turn.role !== 'user' || turn.content.trim() === '') return;
      const state = (turn.trace as Record<string, unknown> | undefined)?.state;
      if (typeof state === 'string' && INJECTED_TRACE_STATES.has(state)) return;
      const submittedAt = typeof turn.startedAtMs === 'number' && Number.isFinite(turn.startedAtMs)
        ? turn.startedAtMs
        : typeof turn.finishedAtMs === 'number' && Number.isFinite(turn.finishedAtMs) ? turn.finishedAtMs : undefined;
      entries.push({
        text: turn.content, taskId: task.id, taskTitle,
        turnRef: typeof turn.id === 'string' && turn.id !== '' ? turn.id : `${task.id}#${turnIndex}`,
        turnIndex, ...(submittedAt !== undefined ? { submittedAt } : {}),
      });
    });
  }
  return { version: PROMPT_INDEX_VERSION, entries };
}

/** Deep-copied plain form suitable for derived-state persistence. */
export function serializePromptIndex(index: PromptIndex): PromptIndex {
  return { version: PROMPT_INDEX_VERSION, entries: index.entries.map((entry) => ({ ...entry })) };
}

export interface PromptIndexParseResult { index: PromptIndex | null; quarantined: number; issues: string[] }

/**
 * Parse persisted derived state. Schema mismatch (not an object, wrong
 * version, entries not an array) discards the whole index (null);
 * corrupt entries are quarantined individually, records untouched.
 */
export function parsePromptIndex(raw: unknown): PromptIndexParseResult {
  if (!isPlainObject(raw) || raw.version !== PROMPT_INDEX_VERSION || !Array.isArray(raw.entries)) {
    return { index: null, quarantined: 0, issues: ['prompt index schema mismatch (discarded; rebuild from records)'] };
  }
  const entries: PromptIndexEntry[] = []; const seen = new Set<string>(); let quarantined = 0;
  for (const entry of raw.entries) {
    const key = isPlainObject(entry) && typeof entry.taskId === 'string' && typeof entry.turnRef === 'string'
      ? `${entry.taskId}\0${entry.turnRef}` : null;
    const valid = isPlainObject(entry)
      && typeof entry.text === 'string' && entry.text.trim() !== ''
      && typeof entry.taskId === 'string' && entry.taskId !== ''
      && typeof entry.turnRef === 'string' && entry.turnRef !== ''
      && (entry.submittedAt === undefined || (typeof entry.submittedAt === 'number' && Number.isFinite(entry.submittedAt)))
      && key !== null && !seen.has(key);
    if (!valid) { quarantined += 1; continue; }
    seen.add(key as string);
    const e = entry as Record<string, unknown>;
    entries.push({
      text: e.text as string, taskId: e.taskId as string,
      taskTitle: typeof e.taskTitle === 'string' ? e.taskTitle : '',
      turnRef: e.turnRef as string,
      turnIndex: typeof e.turnIndex === 'number' && Number.isFinite(e.turnIndex) && e.turnIndex >= 0 ? Math.floor(e.turnIndex) : 0,
      ...(typeof e.submittedAt === 'number' ? { submittedAt: e.submittedAt } : {}),
    });
  }
  return {
    index: { version: PROMPT_INDEX_VERSION, entries }, quarantined,
    issues: quarantined > 0 ? [`prompt index entries quarantined (${quarantined})`] : [],
  };
}

export interface PromptIndexQueryOptions { taskId?: string; limit?: number }

/**
 * Recall ordering: most recent first (submittedAt desc; scan order desc
 * breaks ties/missing timestamps). Empty query = recency browse.
 * Per-task scope is exact; pooled scope never mixes silently (C-21).
 */
export function queryPromptIndex(index: PromptIndex, query: string, opts: PromptIndexQueryOptions = {}): PromptIndexEntry[] {
  const needle = query.trim().toLowerCase();
  const limit = Math.max(0, Math.floor(opts.limit ?? PROMPT_INDEX_DEFAULT_LIMIT));
  if (limit === 0) return [];
  return index.entries
    .map((entry, scanIndex) => ({ entry, scanIndex }))
    .filter(({ entry }) => (opts.taskId === undefined || entry.taskId === opts.taskId)
      && (needle === '' || entry.text.toLowerCase().includes(needle)))
    .sort((a, b) => ((b.entry.submittedAt ?? -Infinity) - (a.entry.submittedAt ?? -Infinity)) || (b.scanIndex - a.scanIndex))
    .slice(0, limit)
    .map(({ entry }) => ({ ...entry }));
}

/** Per-task ↑/↓ source (C-20 stays per-task; pooled is the C-21 toggle). */
export function promptHistoryForTask(index: PromptIndex, taskId: string, opts: { limit?: number } = {}): PromptIndexEntry[] {
  return queryPromptIndex(index, '', { taskId, limit: opts.limit });
}

// --- Derived persistence + adapter scan (same scope, derived key) ---

export interface PromptIndexScopeRef { accountId: string; root: string }
export interface PromptIndexBackend {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
}
/** Derived-state key: scope key namespace + prompt-index version. */
export function promptIndexStorageKey(ref: PromptIndexScopeRef): string {
  return `redchats:code-tasks:v1:${JSON.stringify([ref.accountId, ref.root])}:prompt-index:v${PROMPT_INDEX_VERSION}`;
}
export async function saveDerivedPromptIndex(backend: PromptIndexBackend, ref: PromptIndexScopeRef, index: PromptIndex): Promise<void> {
  await backend.put(promptIndexStorageKey(ref), serializePromptIndex(index));
}
export async function loadDerivedPromptIndex(backend: PromptIndexBackend, ref: PromptIndexScopeRef): Promise<PromptIndexParseResult> {
  const raw = await backend.get(promptIndexStorageKey(ref));
  if (raw === undefined || raw === null) return { index: { version: PROMPT_INDEX_VERSION, entries: [] }, quarantined: 0, issues: [] };
  return parsePromptIndex(raw);
}
export interface PromptIndexScopeSource {
  loadScope(ref: PromptIndexScopeRef): Promise<{ envelope: { tasks: TaskRecord[] } | null }>;
}
/** Build by scanning persisted records through the adapter (S2-21 seam). */
export async function buildPromptIndexFromSource(source: PromptIndexScopeSource, ref: PromptIndexScopeRef): Promise<{ index: PromptIndex; scannedTasks: number }> {
  const loaded = await source.loadScope(ref);
  const tasks = loaded.envelope?.tasks ?? [];
  return { index: buildPromptIndex(tasks), scannedTasks: tasks.length };
}
export const buildPromptIndexFromAdapter = buildPromptIndexFromSource;
/** Rebuild from records and persist as derived state (records untouched). */
export async function refreshDerivedPromptIndex(backend: PromptIndexBackend, ref: PromptIndexScopeRef, tasks: readonly TaskRecord[]): Promise<PromptIndex> {
  const index = buildPromptIndex(tasks);
  await saveDerivedPromptIndex(backend, ref, index);
  return index;
}
