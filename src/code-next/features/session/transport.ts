/**
 * Model-turn transport for Code sessions (extracted from
 * `useCodeSessionNext`; behavior unchanged).
 *
 * - Account model turns: NDJSON frames (`ready`/`delta`/`complete`/`error`)
 *   over the host runtime `request()` helper (session cookies stay in Rust
 *   behind `api_request`), with a plain-JSON completed turn accepted from
 *   older servers.
 * - Local (Ollama) turns: the bridge `localTurn` with a `Channel<string>`
 *   text sink; aborting the signal cancels the Rust-side turn.
 * - `liveText` coalesces streaming deltas to one update per animation frame.
 * - Mode shaping: `withMode` appends the current agent-mode guidance to the
 *   most recent user turn before sending; `completedPlan`/`displayPlan`
 *   detect and strip the plan-ready marker on replies.
 */
import { Channel } from '@tauri-apps/api/core';
import { request } from '../../../runtime/request';
import { cancelLocalTurn, localTurn } from '../../bridge/api';
import type {
  AgentMode,
  ExecutionCapabilities,
  LocalContext,
  ProjectContext,
  Turn,
} from '../../bridge/types';
import { clip } from './contextBudget';

/* ------------------------------------------------------- account streaming */
/* Reimplemented from the previous tree's account-model transport: NDJSON
 * frames (`ready`/`delta`/`complete`/`error`) over `request()`, with a
 * plain-JSON completed turn accepted from older servers. */

const TURN_STREAM_TYPE = 'application/x-ndjson';
const TURN_BODY_LIMIT = 8 * 1024 * 1024;

function assistantTurn(value: unknown): Turn {
  const envelope = value as { message?: Turn } | null;
  const turn = envelope?.message;
  if (
    turn?.role !== 'assistant' || typeof turn.content !== 'string' ||
    (turn.calls !== undefined && (!Array.isArray(turn.calls) || turn.calls.length > 8 ||
      turn.calls.some((call) => !call || typeof call.id !== 'string' ||
        typeof call.name !== 'string' || typeof call.arguments !== 'string'))) ||
    (!turn.content.trim() && !turn.calls?.length)
  ) {
    throw new Error('The coding model returned an invalid response.');
  }
  return turn;
}

function turnFrame(line: string, onText: (delta: string) => void): Turn | undefined {
  if (!line.trim()) return;
  const frame = JSON.parse(line) as {
    type?: string;
    error?: unknown;
    delta?: unknown;
    result?: unknown;
  } | null;
  if (frame?.type === 'ready') return;
  if (frame?.type === 'delta' && typeof frame.delta === 'string') {
    onText(frame.delta);
    return;
  }
  if (frame?.type === 'complete') return assistantTurn(frame.result);
  if (frame?.type === 'error' && typeof frame.error === 'string') throw new Error(frame.error);
  throw new Error('The coding model returned an invalid stream event.');
}

async function readTurnStream(
  body: ReadableStream<Uint8Array>,
  onText: (delta: string) => void,
): Promise<Turn> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let received = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      received += chunk.value?.byteLength ?? 0;
      if (received > TURN_BODY_LIMIT) throw new Error('The coding response exceeded the stream size limit.');
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      if (chunk.done) lines.push(pending);
      for (const line of lines) {
        const turn = turnFrame(line, onText);
        if (turn) return turn;
      }
      if (chunk.done) break;
    }
    throw new Error('The coding response disconnected before the step finished.');
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Turns sent to a model never carry local trace metadata. */
export function modelTurns(messages: Turn[]) {
  return messages.map(({ trace: _trace, ...message }) => message);
}

export async function accountModelTurn(
  model: string,
  messages: Turn[],
  project: Omit<ProjectContext, 'notices'> | undefined,
  execution: ExecutionCapabilities,
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<Turn> {
  const response = await request('/api/agent/turn', {
    method: 'POST',
    signal,
    headers: {
      Accept: TURN_STREAM_TYPE,
      'Content-Type': 'application/json',
      'X-Redchats-Local-Checks': execution.checks.length
        ? `project-v1:${execution.checks.join(',')}` : 'none',
      ...(execution.workspaceCommands ? { 'X-Redchats-Local-Commands': 'workspace-v2' }
        : execution.commands.length ? {
        'X-Redchats-Local-Commands': `snapshot-v1:${execution.commands.join(',')}`,
      } : {}),
    },
    body: JSON.stringify({ model, messages: modelTurns(messages), projectContext: project,
      createDirectory: execution.directoryCreation || undefined }),
  });
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim();
  if (response.ok && type === TURN_STREAM_TYPE && response.body) {
    return readTurnStream(response.body, onText);
  }
  // A previous server version may return the ordinary completed JSON turn.
  const result: unknown = await response.json().catch(() => undefined);
  signal.throwIfAborted();
  if (!response.ok) {
    const error = (result as { error?: unknown } | undefined)?.error;
    throw new Error(typeof error === 'string' ? error : `The coding request failed (${response.status}).`);
  }
  return assistantTurn(result);
}

/** Local Ollama turn via the bridge; aborting cancels the Rust-side turn. */
export async function localModelTurn(
  model: string,
  messages: Turn[],
  context: LocalContext,
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<Turn> {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  const text = new Channel<string>((delta) => {
    if (!signal.aborted) onText(delta);
  });
  const stop = () => {
    void cancelLocalTurn(requestId).catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await localTurn({
      requestId,
      request: { model, messages: modelTurns(messages), ...context },
      text,
    });
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

/* ------------------------------------------------------------- live text */

/** Coalesce streaming deltas to one React update per animation frame. */
export function liveText(append: (delta: string) => void) {
  let frame: number | undefined;
  let pending = '';
  let closed = false;
  return {
    push(delta: string) {
      if (closed) return;
      pending += delta;
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        const value = pending;
        pending = '';
        frame = undefined;
        if (!closed && value) append(value);
      });
    },
    close() {
      closed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      pending = '';
    },
  };
}

/* ------------------------------------------------------------ agent mode */

const PLAN_MARKER = '<!-- redchats:plan-ready -->';
const MODE_GUIDANCE: Record<AgentMode, string> = {
  ask: 'Ask mode is read-only. Explore with project listing, reading, and search. Answer the user with relevant paths and line references. Do not edit or execute commands.',
  plan: 'Plan mode is read-only. Inspect the project and ask focused questions if choices are missing. When ready, write a Markdown plan with steps, file paths, and verification. End only a complete plan with the exact line ' + PLAN_MARKER + '. Do not edit files or run commands.',
  build: 'Build mode is active. Implement the most recent user request. Follow the project instructions and report only checks whose results were observed.',
};

/** Append the current mode guidance to the most recent user turn only. */
export function withMode(turns: Turn[], mode: AgentMode): Turn[] {
  let index = turns.length - 1;
  while (index >= 0 && turns[index].role !== 'user') index--;
  if (index < 0) return turns;
  const input = [...turns];
  const message = turns[index];
  input[index] = { ...message, content: `${message.content}\n\n[Current Redchats session mode]\n${MODE_GUIDANCE[mode]}` };
  return input;
}

export function completedPlan(reply: Turn) {
  if (reply.calls?.length) return;
  const content = reply.content.trimEnd();
  if (!content.endsWith(`\n${PLAN_MARKER}`)) return;
  const text = content.slice(0, -PLAN_MARKER.length).trim();
  if (text) return { text: clip(text, 10_000), approved: false };
}

export function displayPlan(text: string) {
  return text.replaceAll(PLAN_MARKER, '').trimEnd();
}
