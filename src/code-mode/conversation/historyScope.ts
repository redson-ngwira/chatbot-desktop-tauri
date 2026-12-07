// Cross-session prompt-history scope (C-21; producer seam session
// S2-16 pooled submitted-prompt index: derived entries
// `{text, taskId, turnRef, submittedAt}`). Pure model: scope is an
// explicit, visible user gesture — **This task (default)** /
// **All tasks** — never silently mixed. ↑/↓ inline recall (C-20)
// stays strictly per-task in BOTH scopes. Enter in search still
// accepts-to-edit only (C-41, owned by historySearch.ts).

export type HistoryScope = 'this-task' | 'all-tasks';

export const HISTORY_SCOPE_LABELS: Record<HistoryScope, string> = {
  'this-task': 'This task',
  'all-tasks': 'All tasks',
};

/**
 * S2-16 pooled entry shape. Landed producer entries
 * (`PromptIndexEntry`, session/record/promptIndex.ts) carry
 * required taskTitle/turnRef/turnIndex; this consumer shape keeps
 * them optional so older/derived entries still read structurally.
 */
export interface PooledPromptEntry {
  text: string;
  taskId: string;
  taskTitle?: string;
  turnRef?: string;
  turnIndex?: number;
  submittedAt?: number;
}

function isEntry(raw: unknown): raw is PooledPromptEntry {
  return raw !== null && typeof raw === 'object' &&
    typeof (raw as PooledPromptEntry).text === 'string' &&
    (raw as PooledPromptEntry).text !== '' &&
    typeof (raw as PooledPromptEntry).taskId === 'string';
}

/**
 * Structural seam normalisation: an entries array, `{entries: []}`,
 * or `{prompts: []}` (defensive alias) all read; anything else is
 * the honest empty index (producer absent = seam-blocked, no
 * fabricated pooled history).
 */
export function pooledEntriesFromSeam(seam: unknown): PooledPromptEntry[] {
  const list = Array.isArray(seam)
    ? seam
    : seam !== null && typeof seam === 'object'
      ? ((seam as { entries?: unknown }).entries ??
         (seam as { prompts?: unknown }).prompts)
      : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter(isEntry).map((e) => ({ ...e }));
}

/** Chronological (oldest→newest) pooled texts for one scope. */
export function historyForScope(input: {
  scope: HistoryScope;
  /** This task's submitted prompts, oldest→newest (C-20/C-41 shape). */
  thisTask: readonly string[];
  pooled: readonly PooledPromptEntry[];
  currentTaskId?: string;
}): string[] {
  if (input.scope === 'this-task') return [...input.thisTask];
  const scoped = input.pooled
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => {
      const at = a.entry.submittedAt ?? Number.NaN;
      const bt = b.entry.submittedAt ?? Number.NaN;
      if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return at - bt;
      return a.i - b.i;
    })
    .map(({ entry }) => entry);
  return scoped.map((entry) => entry.text);
}

/** Inline ↑/↓ recall is per-task in both scopes (C-20/C-21). */
export function recallHistoryForScope(input: {
  scope: HistoryScope;
  thisTask: readonly string[];
}): readonly string[] {
  void input.scope;
  return input.thisTask;
}

/**
 * Owning-task labels for the currently displayed matches (all-tasks
 * scope). Matches are texts newest-first; each is labelled with its
 * owning task title by consuming pooled occurrences in order, so
 * duplicate texts keep distinct owners where the index has them.
 */
export function pooledLabelsForMatches(
  pooled: readonly PooledPromptEntry[], matches: readonly string[],
): { text: string; label: string }[] {
  const byText = new Map<string, PooledPromptEntry[]>();
  for (const entry of pooled) {
    const bucket = byText.get(entry.text) ?? [];
    bucket.push(entry);
    byText.set(entry.text, bucket);
  }
  const seen = new Map<string, number>();
  return matches.map((text) => {
    const at = seen.get(text) ?? 0;
    seen.set(text, at + 1);
    const entry = byText.get(text)?.[at] ?? byText.get(text)?.[0];
    const label = entry === undefined
      ? ''
      : (entry.taskTitle !== undefined && entry.taskTitle !== ''
        ? entry.taskTitle : entry.taskId);
    return { text, label };
  });
}

export function nextHistoryScope(scope: HistoryScope): HistoryScope {
  return scope === 'this-task' ? 'all-tasks' : 'this-task';
}
