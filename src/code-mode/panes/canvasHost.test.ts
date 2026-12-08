// Canvas host glue: root resolution + list delegation over a fake
// invoke, plus the pure display-name/filter mapping the pane uses.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canvasDisplayName, filterCanvases, loadCanvasList,
} from './canvasHost.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { CanvasListItem } from '../bridge/ports/canvas.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], items: CanvasListItem[]): BridgeInvoke {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    if (command === 'agent_current_dir') return '/tmp/proj' as T;
    if (command === 'agent_canvas_list') return items as T;
    throw new Error(`unexpected command ${command}`);
  };
}

const ITEMS: CanvasListItem[] = [
  { path: 'alpha.canvas.tsx', component: 'Alpha', title: null },
  { path: 'boards/revenue.canvas.tsx', component: 'Revenue', title: 'Revenue Board' },
  { path: 'boards/panel.canvas.tsx', component: null, title: null },
];

describe('canvasHost load', () => {
  it('resolves cwd first, then lists canvases under that root', async () => {
    const calls: Call[] = [];
    const items = await loadCanvasList(fakeInvoke(calls, ITEMS));
    assert.deepEqual(items, ITEMS);
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'agent_canvas_list']);
    assert.deepEqual(calls[1]?.args, { root: '/tmp/proj' });
  });

  it('propagates host rejections (missing root)', async () => {
    const failing: BridgeInvoke = async <T>(command: string): Promise<T> => {
      if (command === 'agent_canvas_list') throw new Error('project root /nope unavailable');
      return '/nope' as T;
    };
    let message = '';
    try {
      await loadCanvasList(failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'project root /nope unavailable');
  });
});

describe('canvasHost mapping', () => {
  it('display name prefers title, then component, then path', () => {
    assert.equal(canvasDisplayName(ITEMS[1]), 'Revenue Board');
    assert.equal(canvasDisplayName(ITEMS[0]), 'Alpha');
    assert.equal(canvasDisplayName(ITEMS[2]), 'boards/panel.canvas.tsx');
  });

  it('filter matches path/component/title case-insensitively; blank keeps all', () => {
    assert.deepEqual(filterCanvases(ITEMS, '  '), ITEMS);
    assert.deepEqual(filterCanvases(ITEMS, 'REVENUE'), [ITEMS[1]]);
    assert.deepEqual(filterCanvases(ITEMS, 'alpha'), [ITEMS[0]]);
    assert.deepEqual(filterCanvases(ITEMS, 'boards/panel'), [ITEMS[2]]);
    assert.deepEqual(filterCanvases(ITEMS, 'nope'), []);
  });
});
