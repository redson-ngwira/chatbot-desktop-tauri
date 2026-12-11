// Canvas state sidecar routing: project reads/writes go through
// the fenced host commands with the resolved workspace root.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadCanvasData, saveCanvasData } from './canvasHost.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resetWorkspaceRootForTest } from '../app/workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], data: Record<string, unknown>): BridgeInvoke {
  resetWorkspaceRootForTest();
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    if (command === 'agent_current_dir') return '/tmp/proj' as T;
    if (command === 'agent_canvas_data_read') return data as T;
    if (command === 'agent_canvas_data_write') return undefined as T;
    throw new Error(`unexpected command ${command}`);
  };
}

describe('canvasData sidecar routing', () => {
  it('reads project canvas state under the resolved root', async () => {
    const calls: Call[] = [];
    const data = await loadCanvasData('canvases/board.canvas.tsx', false, fakeInvoke(calls, { count: 2 }));
    assert.deepEqual(data, { count: 2 });
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'agent_canvas_data_read']);
    assert.deepEqual(calls[1]?.args, { root: '/tmp/proj', path: 'canvases/board.canvas.tsx', home: false });
  });

  it('writes home canvas state with the home flag set', async () => {
    const calls: Call[] = [];
    await saveCanvasData('board.canvas.tsx', true, { tab: 'mine' }, fakeInvoke(calls, {}));
    assert.deepEqual(calls[1]?.args, { root: '/tmp/proj', path: 'board.canvas.tsx', home: true, data: { tab: 'mine' } });
  });
});
