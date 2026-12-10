// Terminal prompt chrome: real cwd from the workspace store
// (code_root / agent_current_dir), honest placeholders for the user
// and for non-Tauri, and a failed lookup that never invents a path.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  loadTerminalChrome, terminalChromePlaceholder,
  TERMINAL_CWD_PLACEHOLDER, TERMINAL_USER_PLACEHOLDER,
} from './terminalChrome.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import {
  configureWorkspaceAccount, resetWorkspaceRootForTest,
} from '../app/workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], root: string | null = null): BridgeInvoke {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'code_root': return root as T;
      case 'agent_current_dir': return '/tmp/cwd-proj' as T;
      default: throw new Error(`unexpected command ${command}`);
    }
  };
}

describe('terminal prompt chrome', () => {
  it('uses honest placeholders, never a fabricated user or path', () => {
    const p = terminalChromePlaceholder();
    assert.deepEqual(p, {
      cwd: TERMINAL_CWD_PLACEHOLDER, user: TERMINAL_USER_PLACEHOLDER, live: false,
    });
    assert.equal(/vincent/i.test(`${p.cwd} ${p.user}`), false);
  });

  it('does not call the host outside Tauri', async () => {
    const calls: Call[] = [];
    assert.deepEqual(await loadTerminalChrome(fakeInvoke(calls), false), terminalChromePlaceholder());
    assert.deepEqual(calls, []);
  });

  it('loads the real agent_current_dir cwd in Tauri (user stays a placeholder)', async () => {
    resetWorkspaceRootForTest();
    const calls: Call[] = [];
    const chrome = await loadTerminalChrome(fakeInvoke(calls), true);
    assert.deepEqual(chrome, {
      cwd: '/tmp/cwd-proj', user: TERMINAL_USER_PLACEHOLDER, live: true,
    });
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir']);
  });

  it('prefers a remembered code_root when an account is configured', async () => {
    resetWorkspaceRootForTest();
    configureWorkspaceAccount('acct-7');
    const calls: Call[] = [];
    const chrome = await loadTerminalChrome(fakeInvoke(calls, '/home/acct/proj'), true);
    assert.equal(chrome.cwd, '/home/acct/proj');
    assert.deepEqual(calls.map((c) => c.command), ['code_root']);
    resetWorkspaceRootForTest();
  });

  it('propagates a failed root lookup so the caller can show the placeholder', async () => {
    resetWorkspaceRootForTest();
    const failing: BridgeInvoke = async <T>(command: string): Promise<T> => {
      if (command === 'agent_current_dir') throw new Error('cwd unavailable');
      return null as T;
    };
    let message = '';
    try {
      await loadTerminalChrome(failing, true);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'cwd unavailable');
  });
});
