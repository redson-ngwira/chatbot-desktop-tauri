// Live-preview helper wiring: scope resolution (cached cwd),
// open/control/inspect/close delegation over a fake invoke.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  boundsChanged, boundsForStage, closeLivePreview, controlLivePreview, inspectLivePreview,
  mintPreviewId, navStatusFrom, openLivePreview, pickElementForPoint, resolvePreviewScope,
  statusLivePreview,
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
      case 'code_preview_status':
        return {
          id: 'pv', phase: 'loaded', origin: 'https://www.google.com',
          url: 'https://www.google.com/search?q=hhhh', address: 'https://www.google.com/search?q=hhhh',
          title: 'hhhh - Google Search', loading: false,
          canGoBack: true, canGoForward: false, historyLength: 2,
          blockedReason: null, hostWidth: 800, hostHeight: 600,
        } as T;
      case 'agent_browser_pick':
        return {
          selector: '#rso', tag: 'div', text: 'Results',
          rect: { x: 144, y: 90, width: 288, height: 180 },
        } as T;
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
    const openArgs = calls[1]?.args ?? {};
    assert.equal(openArgs.owner, 'browser-pane');
    assert.equal(openArgs.project, '/tmp/proj');
    assert.equal(openArgs.address, 'https://example.com');
    assert.equal(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(openArgs.id ?? '')), true);
    assert.equal(/^[0-9a-f-]{36}$/.test(mintPreviewId()), true);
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
    assert.equal(/1024×768/.test(summary), true);
    assert.equal(/console errors 2/.test(summary), true);
    await closeLivePreview(scope, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'code_control_preview', 'code_inspect_preview', 'code_close_preview',
    ]);
  });

  it('open passes pane bounds through; status delegates scoped', async () => {
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls);
    const bounds = { x: 120, y: 88, width: 800, height: 600, visible: true };
    await openLivePreview('https://www.google.com/search?q=hhhh', invoke, bounds);
    const openArgs = calls.find((c) => c.command === 'code_open_preview')?.args ?? {};
    assert.equal(openArgs.x, 120);
    assert.equal(openArgs.y, 88);
    assert.equal(openArgs.width, 800);
    assert.equal(openArgs.visible, true);
    const status = await statusLivePreview({ owner: 'browser-pane', project: '/tmp/proj' }, invoke);
    assert.equal(status?.url, 'https://www.google.com/search?q=hhhh');
    assert.equal(status?.title, 'hhhh - Google Search');
    const statusCall = calls.find((c) => c.command === 'code_preview_status');
    assert.deepEqual(statusCall?.args, { owner: 'browser-pane', project: '/tmp/proj' });
  });
});

describe('boundsForStage / boundsChanged / navStatusFrom', () => {
  const stage = { left: 100, top: 50, width: 900, height: 700 };
  it('Fit fills the stage; 100% centers the 412px device width', () => {
    assert.deepEqual(boundsForStage(stage, true, 'Fit'),
      { x: 100, y: 50, width: 900, height: 700, visible: true });
    assert.deepEqual(boundsForStage(stage, true, '100%'),
      { x: 344, y: 50, width: 412, height: 700, visible: true });
    assert.equal(boundsForStage(stage, false, 'Fit').visible, false);
    assert.equal(boundsForStage({ ...stage, width: 0 }, true, 'Fit').visible, false);
  });

  it('dedupes within 1px but emits on visibility flips', () => {
    const a = boundsForStage(stage, true, 'Fit');
    assert.equal(boundsChanged(a, { ...a, x: a.x + 0.5 }), false);
    assert.equal(boundsChanged(a, { ...a, width: a.width + 2 }), true);
    assert.equal(boundsChanged(a, { ...a, visible: false }), true);
    assert.equal(boundsChanged(null, a), true);
  });

  it('maps status to nav chrome; Forward only after a local Back', () => {
    const status = {
      id: 'pv', phase: 'loaded' as const, origin: 'https://www.google.com',
      url: 'https://www.google.com/search?q=hhhh', address: null, title: 't',
      loading: false, canGoBack: true, canGoForward: false, historyLength: 2,
      blockedReason: null, hostWidth: 800, hostHeight: 600,
    };
    assert.deepEqual(navStatusFrom(null, false), {
      url: null, title: null, loading: false, loaded: false,
      canGoBack: false, canGoForward: false, blocked: false,
    });
    assert.equal(navStatusFrom(status, false).canGoForward, false);
    assert.equal(navStatusFrom(status, true).canGoForward, true);
    assert.equal(navStatusFrom(status, false).loaded, true);
    assert.equal(navStatusFrom({ ...status, phase: 'blocked' }, false).blocked, true);
  });
});

describe('pickElementForPoint (annotate element identity)', () => {
  it('maps percents to CSS px and calls agent_browser_pick once', async () => {
    const calls: Call[] = [];
    const pick = await pickElementForPoint(50, 50, { width: 1440, height: 900 }, fakeInvoke(calls));
    assert.equal(pick?.selector, '#rso');
    assert.equal(pick?.tag, 'div');
    assert.equal(pick?.rect.width, 288);
    assert.deepEqual(calls, [{ command: 'agent_browser_pick', args: { x: 720, y: 450 } }]);
  });

  it('returns null without calling the host when the viewport is unknown', async () => {
    const calls: Call[] = [];
    assert.equal(await pickElementForPoint(50, 50, null, fakeInvoke(calls)), null);
    assert.equal(await pickElementForPoint(50, 50, { width: 0, height: 900 }, fakeInvoke(calls)), null);
    assert.deepEqual(calls, []);
  });

  it('falls back to null (point label) when the host pick rejects', async () => {
    const rejecting: BridgeInvoke = async () => { throw new Error('no element at point'); };
    assert.equal(await pickElementForPoint(10, 10, { width: 1440, height: 900 }, rejecting), null);
  });
});
