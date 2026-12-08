// Fixtures for the agent_browser_* pane port: command names and
// camelCase args pass through unchanged; host rejections propagate.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  agentBrowserDevices,
  agentBrowserNavigate,
  agentBrowserPick,
  agentBrowserScreenshot,
} from './browser.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function clean(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
}

/** Fake invoker recording (command, camelCase args); returns `result`. */
function recorder(result: unknown = null): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: clean(args ?? {}) });
    return result as T;
  };
  return { calls, invoke };
}

describe('browser port pass-through (agent_browser_*)', () => {
  it('devices navigates with no host args and returns the list untouched', async () => {
    const devices = [
      { name: 'iPhone 14', width: 390, height: 844, dpr: 3, mobile: true },
      { name: 'Desktop', width: 1280, height: 800, dpr: 1, mobile: false },
    ];
    const { calls, invoke } = recorder(devices);
    const result = await agentBrowserDevices(invoke);
    assert.deepEqual(result, devices);
    assert.deepEqual(calls, [{ command: 'agent_browser_devices', args: {} }]);
  });

  it('navigate forwards url and returns url/title', async () => {
    const nav = { url: 'https://example.com/', title: 'Example' };
    const { calls, invoke } = recorder(nav);
    const result = await agentBrowserNavigate({ url: 'https://example.com/' }, invoke);
    assert.deepEqual(result, nav);
    assert.deepEqual(calls, [{
      command: 'agent_browser_navigate', args: { url: 'https://example.com/' },
    }]);
  });

  it('screenshot forwards deviceName when given and omits it otherwise', async () => {
    const shot = {
      device: 'iPhone 14', width: 390, height: 844, byteLen: 3, pngBase64: 'AAA',
    };
    const { calls, invoke } = recorder(shot);
    const result = await agentBrowserScreenshot({ deviceName: 'iPhone 14' }, invoke);
    assert.deepEqual(result, shot);
    await agentBrowserScreenshot({}, invoke);
    await agentBrowserScreenshot(undefined, invoke);
    assert.deepEqual(calls, [
      { command: 'agent_browser_screenshot', args: { deviceName: 'iPhone 14' } },
      { command: 'agent_browser_screenshot', args: {} },
      { command: 'agent_browser_screenshot', args: {} },
    ]);
  });

  it('pick forwards x/y coordinates', async () => {
    const pick = {
      selector: '#main div.card', tag: 'div', text: 'Hello',
      rect: { x: 10, y: 20, width: 100, height: 40 },
    };
    const { calls, invoke } = recorder(pick);
    const result = await agentBrowserPick({ x: 12, y: 34 }, invoke);
    assert.deepEqual(result, pick);
    assert.deepEqual(calls, [{
      command: 'agent_browser_pick', args: { x: 12, y: 34 },
    }]);
  });

  it('propagates host rejections unchanged from every wrapper', async () => {
    // Ambient node:assert types have no `rejects`; catch by hand.
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('browser host unavailable');
    };
    const messageOf = async (run: () => Promise<unknown>): Promise<string> => {
      try {
        await run();
        return '';
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    assert.equal(await messageOf(() => agentBrowserDevices(failing)), 'browser host unavailable');
    assert.equal(
      await messageOf(() => agentBrowserNavigate({ url: 'https://example.com/' }, failing)),
      'browser host unavailable',
    );
    assert.equal(await messageOf(() => agentBrowserScreenshot({}, failing)), 'browser host unavailable');
    assert.equal(await messageOf(() => agentBrowserPick({ x: 1, y: 2 }, failing)), 'browser host unavailable');
  });
});
