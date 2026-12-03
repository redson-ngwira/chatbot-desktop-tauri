import type { Turn } from './types';

export interface LiveTool {
  callId: string;
  state: 'preparing' | 'approval' | 'running';
  output?: Partial<Record<OutputStream, string>>;
}

export type OutputStream = 'stdout' | 'stderr';

export function appendToolOutput(active: LiveTool | undefined, callId: string, stream: OutputStream, text: string) {
  if (active?.callId !== callId || active.state !== 'running' || !text) return active;
  const current = active.output?.[stream] ?? '';
  return { ...active, output: { ...active.output, [stream]: (current + text).slice(0, 8_000) } };
}

export function modelTurns(messages: Turn[]) {
  return messages.map(({ trace: _trace, ...message }) => message);
}

export function toolResult(
  toolId: string,
  outcome: { text: string; failed: boolean },
  started?: number,
  state?: NonNullable<Turn['trace']>['state'],
): Turn {
  return {
    role: 'tool',
    toolId,
    content: outcome.text,
    failed: outcome.failed,
    trace: {
      state: state ?? (outcome.failed ? 'failed' : 'succeeded'),
      durationMs: started === undefined ? undefined : Math.round(performance.now() - started),
    },
  };
}
