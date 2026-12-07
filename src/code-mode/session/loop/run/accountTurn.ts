// Account NDJSON turn (D5, STR-1…STR-6): fresh ids reserved before any await, never a session retry past first byte (runtime seenChunk gate owns its table; rounds.ts owns the sole STR-3 overflow exception as a new logical request). Framing G-71: `\n` split via streaming UTF-8 decoder, malformed lines counted+ignored, legacy plain-JSON parsed whole, 4 MiB decoded cap. Completed frames authoritative (STR-2); post-terminal ignored; errors message-only (STR-6).
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import { newId } from '../../../../runtime/id.ts';
import { TransportError } from '../../../../runtime/events.ts';
import { ACCOUNT_STREAM_CAP_BYTES, COALESCE_BYTES, MAX_DELTA_BYTES, SYNTHESIS_PURPOSE, SYNTHESIS_TIMEOUT_MS } from '../../window/limits.ts';
import type { SessionTurn, SessionTurnAttachment } from '../../record/schema.ts';
import { utf8Bytes } from '../../window/measure.ts';
import { attachmentKind, attachmentRoleError, type GateAttachment } from '../../catalog/modalityGate.ts';
import { serialiseStable } from '../policy/guidance.ts';

export const ACCOUNT_TURN_PATH = '/api/agent/turn';

export class AccountTurnError extends Error {
  readonly code: 'http-status' | 'stream-interrupted' | 'overflow' | 'aborted' | 'build' | 'transport';
  readonly status?: number; readonly overflow: boolean; readonly logicalId: string;
  readonly attemptId: string; readonly seenChunk: boolean; readonly willRetry = false;
  constructor(message: string, init: { code: AccountTurnError['code']; logicalId: string; attemptId: string; status?: number; overflow?: boolean; seenChunk?: boolean }) {
    super(message); this.name = 'AccountTurnError'; this.code = init.code;
    this.logicalId = init.logicalId; this.attemptId = init.attemptId;
    if (init.status !== undefined) this.status = init.status;
    this.overflow = init.overflow ?? false; this.seenChunk = init.seenChunk ?? false;
  }
}

const OVERFLOW_RE = /context[_ ]?(exceeded|length|overflow)|maximum context|too (large|many tokens)|prompt is too long/i;

/** STR-3 eligibility: provider context-overflow only (closed list). */
export function isContextOverflowError(error: unknown): boolean {
  if (error instanceof AccountTurnError) return error.overflow;
  const s = error as { overflow?: unknown; status?: unknown; wireMessage?: unknown } | null;
  return s?.overflow === true || (s?.status === 400 && typeof s.wireMessage === 'string' && OVERFLOW_RE.test(s.wireMessage));
}

export interface AccountTransportInput { path: string; body: unknown; signal: AbortSignal; logicalId: string; attemptId: string }
export type AccountChunkSource = AsyncIterable<Uint8Array>;
export type AccountTransport = (input: AccountTransportInput) => Promise<AccountChunkSource>;

async function defaultTransport(input: AccountTransportInput): Promise<AccountChunkSource> {
  // Lazy: request.ts uses extensionless internal imports Node ESM cannot
  // resolve under strip-only test runs; Vite resolves them in-app. Tests
  // always inject a transport, so this path loads only in the real app.
  const { request: runtimeRequest } = await import('../../../../runtime/request.ts');
  const response = await runtimeRequest(input.path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: serialiseStable(input.body), signal: input.signal });
  if (!response.ok) {
    const bodyText = (await response.text().catch(() => '')).slice(0, 8192);
    const overflow = response.status === 400 && OVERFLOW_RE.test(bodyText);
    throw new AccountTurnError(
      overflow ? 'The request exceeds the model context limit. It was not retried automatically.' : `The server returned an error (${response.status}). Try again.`,
      { code: overflow ? 'overflow' : 'http-status', status: response.status, overflow, logicalId: input.logicalId, attemptId: input.attemptId });
  }
  if (response.body === null) return (async function* () { /* empty */ })();
  return response.body as unknown as AccountChunkSource;
}

export interface EffortModelFacts { reasoningLevels?: string[]; defaultReasoningLevel?: string }
interface BuildIds { logicalId: string; attemptId: string }

/** Effort honesty (M7-8/G-63): synthesis sends none; user turns only catalog-exposed levels (invalid errors listing levels); otherwise backend default. */
export function resolveEffort(model: EffortModelFacts, effort: string | undefined, purpose: string | undefined, ids: BuildIds): string | undefined {
  if (purpose === SYNTHESIS_PURPOSE || effort === undefined) return undefined;
  const levels = model.reasoningLevels;
  if (levels === undefined || levels.length === 0) return undefined;
  if (!levels.includes(effort)) throw new AccountTurnError(`Reasoning effort "${effort}" is not available for this model. Available levels: ${levels.join(', ')}.`, { code: 'build', ...ids });
  return effort;
}

function serialiseTurn(turn: SessionTurn, ids: BuildIds): Record<string, unknown> {
  const atts = (turn.attachments ?? []) as unknown as GateAttachment[];
  const roleError = attachmentRoleError(turn.role, atts);
  if (roleError !== null) throw new AccountTurnError(roleError, { code: 'build', ...ids });
  const base: Record<string, unknown> = { role: turn.role };
  if (turn.toolId !== undefined) base.toolId = turn.toolId;
  if (turn.calls !== undefined) base.calls = turn.calls;
  if (atts.length === 0) { base.content = turn.content; return base; }
  // G-69: images precede their text, labelled sequentially.
  const parts: Record<string, unknown>[] = []; const labels: string[] = []; let imageNo = 0;
  for (const att of atts) {
    if (attachmentKind(att) === 'image') {
      // F22 guard (I2-2): HEIC/GIF refused at build (M-11 branch), never passed through.
      if (['image/heic', 'image/heif', 'image/gif'].includes((att.mime ?? '').toLowerCase())) throw new AccountTurnError(`Cannot send a ${(att.mime ?? '').slice(6).toUpperCase()} image: convert it to PNG or JPEG, then attach it again.`, { code: 'build', ...ids });
      imageNo += 1; labels.push(`Image ${imageNo}:`);
      parts.push({ type: 'image', label: `Image ${imageNo}:`, mime: att.mime, uploadId: att.uploadId, detail: att.detail });
    }
  }
  for (const att of atts) {
    const kind = attachmentKind(att);
    if (kind !== 'image' && kind !== 'file' && kind !== 'text') parts.push({ type: kind, mime: att.mime, uploadId: att.uploadId, name: att.name });
    const derived = (att as unknown as SessionTurnAttachment).derivedText;
    const derivedBody = (derived as { text?: unknown } | undefined)?.text;
    if (derived !== undefined && typeof derivedBody === 'string') parts.push({ type: 'text', text: `[derived text from ${derived.filename} (${derived.method})]\n${derivedBody}` });
  }
  parts.push({ type: 'text', text: labels.length > 0 ? `${labels.join('\n')}${turn.content !== '' ? `\n${turn.content}` : ''}` : turn.content });
  base.content = parts;
  return base;
}

export interface AccountTurnSpec { model: CodingModel; turns: readonly SessionTurn[]; projectContextText?: string | null; instructionText?: string | null; purpose?: string; effort?: string }

/** Build the wire body (stable key order via serialiseStable at send). */
export function buildAccountTurnBody(spec: AccountTurnSpec, ids: BuildIds): Record<string, unknown> {
  const body: Record<string, unknown> = { model: spec.model.id, messages: spec.turns.map((t) => serialiseTurn(t, ids)) };
  if (spec.projectContextText) body.projectContext = spec.projectContextText;
  if (spec.instructionText) body.instructions = spec.instructionText;
  if (spec.purpose !== undefined) body.purpose = spec.purpose;
  const effort = resolveEffort(spec.model, spec.effort, spec.purpose, ids);
  if (effort !== undefined) body.effort = effort;
  return body;
}

export interface NdjsonDiagnostics { malformedLines: number; bytes: number; frames: number }

/** Streaming NDJSON parser (G-71): partial lines/codepoints held across chunks; malformed counted, never fatal; legacy `{`-first whole-body JSON parsed at finish. */
export class NdjsonStreamParser {
  private decoder = new TextDecoder('utf-8'); private buffer = ''; private rawHead = ''; private sawFrame = false;
  private encoder = new TextEncoder();
  readonly diagnostics: NdjsonDiagnostics = { malformedLines: 0, bytes: 0, frames: 0 };
  private readonly ids: BuildIds;
  private readonly capBytes: number;
  constructor(ids: BuildIds, capBytes = ACCOUNT_STREAM_CAP_BYTES) { this.ids = ids; this.capBytes = capBytes; }
  push(chunk: Uint8Array): unknown[] {
    const text = this.decoder.decode(chunk, { stream: true });
    this.diagnostics.bytes += this.encoder.encode(text).length;
    if (this.diagnostics.bytes > this.capBytes) throw new AccountTurnError('The response stream exceeded the size limit and was interrupted.', { code: 'stream-interrupted', ...this.ids, seenChunk: this.sawFrame });
    if (!this.sawFrame) this.rawHead += text;
    this.buffer += text;
    const lines = this.buffer.split('\n'); this.buffer = lines.pop() ?? '';
    const out: unknown[] = [];
    for (const line of lines) {
      const trimmed = line.trim(); if (trimmed === '') continue;
      try { out.push(JSON.parse(trimmed)); this.sawFrame = true; this.diagnostics.frames += 1; }
      catch { this.diagnostics.malformedLines += 1; }
    }
    if (this.sawFrame) this.rawHead = '';
    return out;
  }
  finish(): unknown[] {
    this.buffer += this.decoder.decode();
    const tail = this.buffer.trim(); this.buffer = '';
    if (!this.sawFrame && this.rawHead.trim().startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(this.rawHead.trim());
        this.diagnostics.malformedLines = 0; this.diagnostics.frames += 1; this.sawFrame = true; this.rawHead = '';
        return [parsed];
      } catch { /* fall through to tail */ }
    }
    if (tail === '') return [];
    try { this.diagnostics.frames += 1; return [JSON.parse(tail)]; }
    catch { this.diagnostics.malformedLines += 1; return []; }
  }
}

function sliceByBytes(text: string, maxBytes: number): string[] {
  const out: string[] = []; let piece = ''; let pieceBytes = 0;
  for (const char of text) {
    const w = utf8Bytes(char);
    if (pieceBytes + w > maxBytes && piece !== '') { out.push(piece); piece = ''; pieceBytes = 0; }
    piece += char; pieceBytes += w;
  }
  if (piece !== '') out.push(piece);
  return out;
}

function frameText(obj: Record<string, unknown>): string | undefined {
  for (const key of ['text', 'content', 'delta']) if (typeof obj[key] === 'string') return obj[key] as string;
  const msg = obj.message;
  if (typeof msg === 'object' && msg !== null) { const inner = (msg as Record<string, unknown>).content; if (typeof inner === 'string') return inner; }
  return undefined;
}

function frameCalls(obj: Record<string, unknown>): ToolCall[] {
  const raw: unknown = obj.calls ?? obj.toolCalls ?? (typeof obj.message === 'object' && obj.message !== null ? (obj.message as Record<string, unknown>).calls : undefined);
  if (!Array.isArray(raw)) return [];
  const calls: ToolCall[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue;
    calls.push({ id: rec.id, name: rec.name, arguments: typeof rec.arguments === 'string' ? rec.arguments : serialiseStable(rec.arguments) });
  }
  return calls;
}

export interface AccountReply { text: string; calls: ToolCall[]; complete: boolean; servedModel?: string; fallbackFrom?: string; reasoning?: string; logicalId: string; attemptId: string; diagnostics: NdjsonDiagnostics & { droppedDeltas: number; droppedDeltaBytes: number } }
export interface ConsumeOptions { signal?: AbortSignal; onDelta?: (chunk: string) => void; ids: BuildIds; streamCapBytes?: number }

/** Consume a chunk source into one authoritative reply (STR-2/STR-4). */
export async function consumeAccountStream(source: AccountChunkSource, opts: ConsumeOptions): Promise<AccountReply> {
  const parser = new NdjsonStreamParser(opts.ids, opts.streamCapBytes);
  const iterator = source[Symbol.asyncIterator]();
  let deltaText = ''; let pendingDelta = ''; let droppedDeltas = 0; let droppedDeltaBytes = 0;
  let terminal = false; let finalText: string | undefined; let finalCalls: ToolCall[] = [];
  let servedModel: string | undefined; let fallbackFrom: string | undefined; let reasoning: string | undefined;
  const flushDeltas = (force: boolean): void => {
    if (opts.onDelta === undefined || pendingDelta === '') return;
    if (!force && utf8Bytes(pendingDelta) < COALESCE_BYTES) return;
    for (const piece of sliceByBytes(pendingDelta, COALESCE_BYTES)) opts.onDelta(piece);
    pendingDelta = '';
  };
  const echoFields = (obj: Record<string, unknown>): void => {
    if (typeof obj.servedModel === 'string') servedModel = obj.servedModel;
    if (typeof obj.fallbackFrom === 'string') fallbackFrom = obj.fallbackFrom;
    if (typeof obj.reasoning === 'string') reasoning = obj.reasoning;
  };
  const applyFrame = (frame: unknown): void => {
    if (terminal || typeof frame !== 'object' || frame === null) return;
    const obj = frame as Record<string, unknown>;
    const type = typeof obj.type === 'string' ? obj.type : '';
    if (type === 'error') {
      const rawMsg = (typeof obj.error === 'object' && obj.error !== null ? (obj.error as Record<string, unknown>).message : undefined) ?? obj.message;
      const message = typeof rawMsg === 'string' && rawMsg !== '' ? rawMsg.slice(0, 2048) : 'The server reported an error.';
      throw new AccountTurnError(message, { code: 'transport', ...opts.ids, seenChunk: deltaText !== '' });
    }
    if (type === 'complete' || type === 'done' || type === 'final' || type === 'message' || type === 'reply') {
      terminal = true; finalText = frameText(obj) ?? deltaText; finalCalls = frameCalls(obj); echoFields(obj);
      if (typeof obj.message === 'object' && obj.message !== null) echoFields(obj.message as Record<string, unknown>);
      return;
    }
    if (type === 'delta' || type === 'text-delta' || type === 'content-delta' || type === '') {
      const text = frameText(obj);
      if (text === undefined || text === '') return;
      const bytes = utf8Bytes(text);
      if (bytes > MAX_DELTA_BYTES) { droppedDeltas += 1; droppedDeltaBytes += bytes; return; }
      deltaText += text; pendingDelta += text; flushDeltas(false);
    }
  };
  try {
    for (;;) {
      if (opts.signal?.aborted) {
        const reason: unknown = (opts.signal as { reason?: unknown }).reason;
        const err = new AccountTurnError(reason instanceof Error ? reason.message : 'Request cancelled.', { code: 'aborted', ...opts.ids, seenChunk: deltaText !== '' });
        if (reason !== undefined) (err as { cause?: unknown }).cause = reason;
        throw err;
      }
      const next = await iterator.next();
      if (next.done) break;
      for (const frame of parser.push(next.value)) applyFrame(frame);
      if (terminal) break;
    }
    if (!terminal) for (const frame of parser.finish()) applyFrame(frame);
  } finally {
    void iterator.return?.().catch(() => undefined);
  }
  flushDeltas(true);
  const reply: AccountReply = { text: finalText ?? deltaText, calls: finalCalls, complete: terminal, logicalId: opts.ids.logicalId, attemptId: opts.ids.attemptId, diagnostics: { ...parser.diagnostics, droppedDeltas, droppedDeltaBytes } };
  if (servedModel !== undefined) reply.servedModel = servedModel;
  if (fallbackFrom !== undefined) reply.fallbackFrom = fallbackFrom;
  if (reasoning !== undefined) reply.reasoning = reasoning;
  return reply;
}

export interface RunAccountTurnDeps { transport?: AccountTransport; path?: string; signal?: AbortSignal; onDelta?: (chunk: string) => void; newId?: () => string }

function wrapTransportError(error: unknown, ids: BuildIds): unknown {
  if (error instanceof AccountTurnError) return error;
  if (error instanceof TransportError) {
    const overflow = error.status === 400 && OVERFLOW_RE.test(error.wireMessage);
    // TransportError (14a) does not retain seenChunk as a property;
    // terminalState encodes it. Read defensively, default false.
    const seen = (error as unknown as { seenChunk?: unknown }).seenChunk === true;
    return new AccountTurnError(error.message, { code: overflow ? 'overflow' : 'transport', status: error.status, overflow, ...ids, seenChunk: seen });
  }
  return error;
}

/** One account turn attempt (STR-1): ids reserved synchronously before any await; transport invoked exactly once; never retries (rounds owns STR-3). */
export async function runAccountTurnOnce(spec: AccountTurnSpec, deps: RunAccountTurnDeps = {}): Promise<AccountReply> {
  const mint = deps.newId ?? newId;
  const ids: BuildIds = { logicalId: mint(), attemptId: mint() };
  const body = buildAccountTurnBody(spec, ids);
  const transport = deps.transport ?? defaultTransport;
  let source: AccountChunkSource;
  try {
    source = await transport({ path: deps.path ?? ACCOUNT_TURN_PATH, body, signal: deps.signal ?? new AbortController().signal, ...ids });
  } catch (error) { throw wrapTransportError(error, ids); }
  try { return await consumeAccountStream(source, { signal: deps.signal, onDelta: deps.onDelta, ids }); }
  catch (error) { throw wrapTransportError(error, ids); }
}

export interface SynthesisTransportInput { model: CodingModel; content: string; signal?: AbortSignal; timeoutMs?: number; transport?: AccountTransport; newId?: () => string }

/** Synthesis transport half (§D4): one user message, no tools/context, purpose `code-synthesis`, no effort, 18 s deadline chained to run signal. Tool-call replies reported via toolCallCount for caller discard. */
export async function runCodeSynthesis(input: SynthesisTransportInput): Promise<{ text: string; toolCallCount: number; logicalId: string; attemptId: string }> {
  const controller = new AbortController();
  const parent = input.signal;
  const onParentAbort = (): void => controller.abort();
  if (parent?.aborted) controller.abort(); else parent?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? SYNTHESIS_TIMEOUT_MS);
  try {
    const reply = await runAccountTurnOnce({ model: input.model, turns: [{ role: 'user', content: input.content }], purpose: SYNTHESIS_PURPOSE }, { transport: input.transport, signal: controller.signal, newId: input.newId });
    return { text: reply.text, toolCallCount: reply.calls.length, logicalId: reply.logicalId, attemptId: reply.attemptId };
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener('abort', onParentAbort);
  }
}
