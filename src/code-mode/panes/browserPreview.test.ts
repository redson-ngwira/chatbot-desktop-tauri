// Live-preview helper wiring: scope resolution (cached cwd),
// open/control/inspect/close delegation over a fake invoke.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  closeLivePreview, controlLivePreview, inspectLivePreview,
  openLivePreview, resolvePreviewScope,
} from './browserPreview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[]): BridgeInvoke {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'agent_current_dir': return '/tmp/proj' as T;
      case 'code_open_preview':
        return { id: 'main', origin: 'https://example.com', address: 'https://example.com' } as T;
      case 'code_inspect_preview':
        return {
          origin: 'https://example.com', path: '/', width: 800, height: 600,
          documentWidth: 1024, documentHeight: 768, dpr: 1, domReadyMs: 10,
          loadMs: 42, scanCount: 1, overflowTotal: 0, overflow: [],
          consoleEntries: [], consoleTotal: 2, consoleDropped: 0,
          hostWidth: 800, hostHeight: 600, sizeMismatch: false,
        } as T;
      default: return {} as T;
    }
  };
}

describe('browserPreview scope + open', () => {
  it('resolves scope from cwd once (cached) and opens with pane scope', async () => {
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls);
    const { scope, opened } = await openLivePreview('https://example.com', invoke);
    assert.deepEqual(scope, { owner: 'browser-pane', project: '/tmp/proj' });
    assert.equal(opened.origin, 'https://example.com');
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'code_open_preview']);
    assert.deepEqual(calls[1]?.args, {
      owner: 'browser-pane', project: '/tmp/proj', id: 'main', address: 'https://example.com',
    });
    // Cached: a second resolve does not invoke again.
    const again = await resolvePreviewScope(invoke);
    assert.deepEqual(again, scope);
    assert.equal(calls.filter((c) => c.command === 'agent_current_dir').length, 1);
  });

  it('control/inspect/close delegate with the scope', async () => {
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls);
    const scope = { owner: 'browser-pane', project: '/tmp/proj' };
    await controlLivePreview(scope, { kind: 'reload' }, invoke);
    assert.deepEqual(calls[0]?.args, {
      owner: 'browser-pane', project: '/tmp/proj', action: { kind: 'reload' },
    });
    const summary = await inspectLivePreview(scope, invoke);
    assert.match(summary, /1024×768/);
    assert.match(summary, /console errors 2/);
    await closeLivePreview(scope, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'code_control_preview', 'code_inspect_preview', 'code_close_preview',
    ]);
  });
});
