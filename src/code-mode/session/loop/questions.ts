// ask_question producer (C-47): argument normalisation, answer
// content, and the resolve-once question waiter registry. Split from
// toolCalls.ts for the size ratchet; toolCalls.ts re-exports these so
// the coordinator API (`pendingQuestion`/`answerQuestion`) is stable.
// Waiter semantics mirror WaiterRegistry: first of {answer, skip,
// stop, abort, timeout} wins; stop/abort/drop/timeout resolve as skip.

/** Session-handled question tool (C-47 producer): never sent to host dispatch. */
export const ASK_QUESTION_TOOL = 'ask_question';
export const QUESTION_INVALID_REFUSAL = 'ask_question arguments must include a question and at least one option and were refused.';
export interface QuestionOption { id: string; label: string }
/** Pending question snapshot (in-memory coordinator state). Spec'd core fields plus `blocking` (always true: this producer awaits the tool turn), `allowOther`, `deadlineMs` for the QuestionCard countdown. */
export interface PendingQuestion {
  callId: string; question: string; options: QuestionOption[];
  multiSelect: boolean; timeoutMs?: number | null;
  blocking: boolean; allowOther: boolean; deadlineMs?: number | null;
}
export interface QuestionAnswer { selectedOptionIds?: readonly string[]; text?: string; freeText?: string }
/** String shorthand = free text / card label; string[] = selected ids. */
export type QuestionAnswerInput = QuestionAnswer | readonly string[] | string;
export type OnPendingQuestion = (q: PendingQuestion | null) => void;
export interface NormalisedQuestion { question: string; options: QuestionOption[]; multiSelect: boolean; timeoutMs: number | null; allowOther: boolean }
export type QuestionResolution = { kind: 'answered'; answer: QuestionAnswerInput } | { kind: 'skip'; origin: 'stop' | 'abort' | 'dropped' | 'timeout' };

/** Tolerate model shapes: options|choices, string|{id,label|text}, timeoutMs|*Seconds. */
export function normaliseQuestionArgs(args: unknown): NormalisedQuestion | null {
  if (typeof args !== 'object' || args === null) return null;
  const rec = args as Record<string, unknown>; const question = typeof rec.question === 'string' ? rec.question.trim() : '';
  if (question === '') return null;
  const raw = Array.isArray(rec.options) ? rec.options : Array.isArray(rec.choices) ? rec.choices : [];
  const options: QuestionOption[] = []; const seen = new Set<string>();
  for (const entry of raw) {
    let opt: QuestionOption | null = null;
    if (typeof entry === 'string' && entry.trim() !== '') opt = { id: entry, label: entry };
    else if (typeof entry === 'object' && entry !== null) {
      const e = entry as Record<string, unknown>;
      const label = typeof e.label === 'string' && e.label !== '' ? e.label : typeof e.text === 'string' && e.text !== '' ? e.text : undefined;
      const id = typeof e.id === 'string' && e.id !== '' ? e.id : label;
      if (label !== undefined && id !== undefined) opt = { id, label };
    }
    if (opt !== null && !seen.has(opt.id)) { seen.add(opt.id); options.push(opt); }
  }
  if (options.length === 0) return null;
  const secs = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
  const timeoutMs = secs(rec.timeoutMs) !== null ? Math.floor(secs(rec.timeoutMs) as number) : secs(rec.timeoutSeconds) !== null ? Math.floor((secs(rec.timeoutSeconds) as number) * 1000) : secs(rec.autoContinueSeconds) !== null ? Math.floor((secs(rec.autoContinueSeconds) as number) * 1000) : null;
  return { question, options, multiSelect: rec.multiSelect === true, timeoutMs, allowOther: rec.allowOther !== false };
}
export function normaliseQuestionAnswer(input: QuestionAnswerInput): { selectedOptionIds: string[]; text?: string } {
  if (typeof input === 'string') return { selectedOptionIds: [], ...(input !== '' ? { text: input } : {}) };
  if (Array.isArray(input)) return { selectedOptionIds: input.filter((v): v is string => typeof v === 'string' && v !== '') };
  const rec = input as QuestionAnswer; const text = rec.freeText ?? rec.text;
  return { selectedOptionIds: [...(rec.selectedOptionIds ?? [])].filter((v: string) => typeof v === 'string' && v !== ''), ...(typeof text === 'string' && text !== '' ? { text } : {}) };
}
/** One normal tool-turn content carrying the answer (ids resolved to labels). */
export function questionAnswerContent(pending: PendingQuestion, input: QuestionAnswerInput): string {
  const { selectedOptionIds, text } = normaliseQuestionAnswer(input);
  const labels = selectedOptionIds.map((id) => pending.options.find((o) => o.id === id)?.label ?? id); const head = `Answer to "${pending.question}":`;
  if (labels.length > 0 && text !== undefined && !labels.includes(text)) return `${head} ${labels.join(', ')}\nOther: ${text}`;
  return `${head} ${labels.join(', ') || text || ''}`;
}

interface QuestionEntry { resolve: (r: QuestionResolution) => void; settled: boolean; timer?: unknown; onAbort?: () => void; signal?: AbortSignal }

/** Resolve-once waiters by callId; `onSettle` fires (before resolve) so the runner can clear its pending snapshot. */
export class QuestionWaiterRegistry {
  private readonly waiters = new Map<string, QuestionEntry>();
  private readonly scheduleTimeout: (fn: () => void, ms: number) => unknown;
  private readonly cancelTimeout: (handle: unknown) => void;
  onSettle: ((callId: string) => void) | undefined;
  constructor(scheduleTimeout: (fn: () => void, ms: number) => unknown, cancelTimeout: (handle: unknown) => void) {
    this.scheduleTimeout = scheduleTimeout; this.cancelTimeout = cancelTimeout;
  }
  register(callId: string, signal: AbortSignal | undefined, timeoutMs: number | null): Promise<QuestionResolution> {
    return new Promise<QuestionResolution>((resolve) => {
      const entry: QuestionEntry = { resolve, settled: false, signal };
      if (signal) {
        if (signal.aborted) { this.waiters.set(callId, entry); this.finish(callId, { kind: 'skip', origin: 'abort' }); return; }
        entry.onAbort = () => { this.finish(callId, { kind: 'skip', origin: 'abort' }); };
        signal.addEventListener('abort', entry.onAbort, { once: true });
      }
      if (timeoutMs !== null) entry.timer = this.scheduleTimeout(() => { this.finish(callId, { kind: 'skip', origin: 'timeout' }); }, timeoutMs);
      this.waiters.set(callId, entry);
    });
  }
  finish(callId: string, resolution: QuestionResolution): boolean {
    const entry = this.waiters.get(callId); if (entry === undefined || entry.settled) return false;
    entry.settled = true; this.waiters.delete(callId);
    if (entry.timer !== undefined) this.cancelTimeout(entry.timer);
    if (entry.onAbort && entry.signal) entry.signal.removeEventListener('abort', entry.onAbort);
    this.onSettle?.(callId);
    entry.resolve(resolution); return true;
  }
  /** Answer resolves; an empty answer records no answer and resolves as a declared skip. */
  answer(callId: string, answer: QuestionAnswerInput): boolean {
    if (!this.waiters.has(callId)) return false;
    const normalised = normaliseQuestionAnswer(answer);
    if (normalised.selectedOptionIds.length === 0 && normalised.text === undefined) return this.finish(callId, { kind: 'skip', origin: 'dropped' });
    return this.finish(callId, { kind: 'answered', answer });
  }
  skip(callId: string): boolean { return this.finish(callId, { kind: 'skip', origin: 'dropped' }); }
  stopAll(): number {
    let count = 0;
    for (const callId of [...this.waiters.keys()]) { if (this.finish(callId, { kind: 'skip', origin: 'stop' })) count += 1; }
    return count;
  }
  has(callId: string): boolean { return this.waiters.has(callId); }
}
