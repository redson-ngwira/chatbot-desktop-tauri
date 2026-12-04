import { request } from '../runtime/request';
import type { ExecutionCapabilities } from './executionCapabilities';
import type { ProjectContext, Turn } from './types';
import { modelTurns } from './trace';

const STREAM_TYPE = 'application/x-ndjson';
const BODY_LIMIT = 8 * 1024 * 1024;

function assistant(value: unknown): Turn {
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

function event(line: string, onText: (delta: string) => void): Turn | undefined {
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
  if (frame?.type === 'complete') return assistant(frame.result);
  if (frame?.type === 'error' && typeof frame.error === 'string') throw new Error(frame.error);
  throw new Error('The coding model returned an invalid stream event.');
}

async function readStream(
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
      if (received > BODY_LIMIT) throw new Error('The coding response exceeded the stream size limit.');
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      if (chunk.done) lines.push(pending);
      for (const line of lines) {
        const turn = event(line, onText);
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

export async function accountModelTurn(
  model: string,
  messages: Turn[],
  projectContext: Omit<ProjectContext, 'notices'> | undefined,
  execution: ExecutionCapabilities,
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<Turn> {
  const response = await request('/api/agent/turn', {
    method: 'POST',
    signal,
    headers: {
      Accept: STREAM_TYPE,
      'Content-Type': 'application/json',
      'X-Redchats-Local-Checks': execution.checks.length
        ? `project-v1:${execution.checks.join(',')}` : 'none',
      ...(execution.workspaceCommands ? { 'X-Redchats-Local-Commands': 'workspace-v2' }
        : execution.commands.length ? {
        'X-Redchats-Local-Commands': `snapshot-v1:${execution.commands.join(',')}`,
      } : {}),
    },
    body: JSON.stringify({ model, messages: modelTurns(messages), projectContext,
      createDirectory: execution.directoryCreation || undefined }),
  });
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim();
  if (response.ok && type === STREAM_TYPE && response.body) {
    return readStream(response.body, onText);
  }
  // A previous server version may return the ordinary completed JSON turn.
  const result: unknown = await response.json().catch(() => undefined);
  signal.throwIfAborted();
  if (!response.ok) {
    const error = (result as { error?: unknown } | undefined)?.error;
    throw new Error(typeof error === 'string' ? error : `The coding request failed (${response.status}).`);
  }
  return assistant(result);
}
