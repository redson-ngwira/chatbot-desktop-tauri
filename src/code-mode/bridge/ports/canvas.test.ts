// Fixtures for the agent_canvas_list port: command name and
// camelCase args pass through unchanged; host rejections propagate.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentCanvasList } from './canvas.ts';
import type { CanvasListItem } from './canvas.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

/** Fake invoker recording (command, args); returns `result`. */
function recorder(result: unknown = null): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: args ?? {} });
    return result as T;
  };
  return { calls, invoke };
}

describe('canvas port pass-through (agent_canvas_list)', () => {
  it('forwards root and returns the discovered list untouched', async () => {
    const items: CanvasListItem[] = [
      { path: 'alpha.canvas.tsx', component: 'Alpha', title: null },
      { path: 'boards/revenue.canvas.tsx', component: 'Revenue', title: 'Revenue Board' },
    ];
    const { calls, invoke } = recorder(items);
    const result = await agentCanvasList({ root: '/tmp/proj' }, invoke);
    assert.deepEqual(result, items);
    assert.deepEqual(calls, [
      { command: 'agent_canvas_list', args: { root: '/tmp/proj' } },
    ]);
  });

  it('propagates host rejections unchanged', async () => {
    // Ambient node:assert types have no `rejects`; catch by hand.
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('project root /nope unavailable');
    };
    let message = '';
    try {
      await agentCanvasList({ root: '/nope' }, failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'project root /nope unavailable');
  });
});
