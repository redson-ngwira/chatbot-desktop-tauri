// Host-terminal wiring: scope resolution (cached cwd), session
// lifecycle over a fake invoke (start/write/resize/poll/close-once),
// and the non-Tauri no-op (fixture fallback stays in the pane).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appendOutputText, clampTerminalSize, describeTerminalPoll, isTauriAvailable,
  resetTerminalScopeCache, resolveTerminalScope, startTerminalSession, terminalSizeForElement,
} from './terminalHost.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resetWorkspaceRootForTest } from '../app/workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }

function must<T>(v: T | null): NonNullable<T> {
  assert.ok(v);
  return v as NonNullable<T>;
}

function fakeInvoke(calls: Call[]): BridgeInvoke {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'agent_current_dir': return '/tmp/proj' as T;
      case 'terminal_start':
        return {
          sessionId: 'term-1-abc', shellId: 'zsh', shellPath: '/bin/zsh',
          cols: args?.cols, rows: args?.rows,
        } as T;
      case 'terminal_write': return { bytesWritten: String(args?.data ?? '').length } as T;
      case 'terminal_resize': return { cols: args?.cols, rows: args?.rows } as T;
      case 'terminal_close': return { outcome: 'draining' } as T;
      case 'terminal_list':
        return [{
          sessionId: 'term-1-abc', shellId: 'zsh', shellPath: '/bin/zsh',
          phase: 'alive', visible: true, cols: 80, rows: 24,
          transcriptBytes: 42, droppedProgressChunks: 0,
        }] as T;
      case 'terminal_poll_output':
        return {
          text: 'hello-term\r\nsecond line\r\npartial', chunkCount: 2,
          droppedProgressChunks: 0, transcriptOmittedBytes: 0,
          readerDone: false, phase: 'alive',
        } as T;
      default: return {} as T;
    }
  };
}

describe('terminalHost lifecycle', () => {
  it('is a no-op outside Tauri (no invoke at all)', async () => {
    const calls: Call[] = [];
    const handle = await startTerminalSession({ invoke: fakeInvoke(calls), isTauri: false });
    assert.equal(handle, null);
    assert.equal(calls.length, 0);
    assert.equal(isTauriAvailable(), false); // node test env: no window/Tauri globals
  });

  it('starts one session with the terminal-pane scope at 80x24, scope cached', async () => {
    resetWorkspaceRootForTest();
    resetTerminalScopeCache();
    const calls: Call[] = [];
    const handle = must(await startTerminalSession({ invoke: fakeInvoke(calls), isTauri: true }));
    assert.equal(handle.sessionId, 'term-1-abc');
    assert.deepEqual(handle.scope, { owner: 'terminal-pane', project: '/tmp/proj' });
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'terminal_start']);
    assert.deepEqual(calls[1]?.args, {
      owner: 'terminal-pane', project: '/tmp/proj', cols: 80, rows: 24,
    });
    // Cached like browserPreview: a second start does not re-resolve cwd.
    const calls2: Call[] = [];
    const again = must(await startTerminalSession({ invoke: fakeInvoke(calls2), isTauri: true }));
    assert.deepEqual(calls2.map((c) => c.command), ['terminal_start']);
    assert.equal(calls2[0]?.args?.project, '/tmp/proj');
    assert.deepEqual(await resolveTerminalScope(fakeInvoke([])), handle.scope);
    await handle.dispose();
    await again.dispose();
  });

  it('writes the exact line payload and polls list for this session', async () => {
    const calls: Call[] = [];
    const handle = must(await startTerminalSession({ invoke: fakeInvoke(calls), isTauri: true }));
    calls.length = 0;
    await handle.write('echo hi\n');
    assert.deepEqual(calls[0]?.args, {
      owner: 'terminal-pane', project: '/tmp/proj', sessionId: 'term-1-abc', data: 'echo hi\n',
    });
    const info = await handle.pollOnce();
    assert.equal(info?.transcriptBytes, 42);
    assert.deepEqual(calls.map((c) => c.command), ['terminal_write', 'terminal_list']);
    assert.deepEqual(calls[1]?.args, { owner: 'terminal-pane', project: '/tmp/proj' });
    // Alive sessions carry no status text — output renders from poll_output.
    assert.equal(describeTerminalPoll(info), null);
    const drained = await handle.pollOutput();
    assert.equal(drained.text, 'hello-term\r\nsecond line\r\npartial');
    assert.equal(drained.phase, 'alive');
    assert.deepEqual(calls.at(-1)?.args, {
      owner: 'terminal-pane', project: '/tmp/proj', sessionId: 'term-1-abc', maxChunks: 32,
    });
    await handle.dispose();
  });

  it('resizes via the host port, dedupes unchanged sizes and clamps', async () => {
    const calls: Call[] = [];
    const handle = must(await startTerminalSession({ invoke: fakeInvoke(calls), isTauri: true }));
    calls.length = 0;
    await handle.resize(80, 24); // already the started size: no call
    assert.equal(calls.length, 0);
    await handle.resize(120, 40);
    await handle.resize(120, 40); // unchanged: deduped
    await handle.resize(9999, 1); // clamped to host bounds 500x2
    const resizes = calls.filter((c) => c.command === 'terminal_resize');
    assert.equal(resizes.length, 2);
    assert.deepEqual(resizes[0]?.args, {
      owner: 'terminal-pane', project: '/tmp/proj', sessionId: 'term-1-abc', cols: 120, rows: 40,
    });
    assert.equal(resizes[1]?.args?.cols, 500);
    assert.equal(resizes[1]?.args?.rows, 2);
    await handle.dispose();
  });

  it('closes exactly once on dispose (idempotent)', async () => {
    const calls: Call[] = [];
    const handle = must(await startTerminalSession({ invoke: fakeInvoke(calls), isTauri: true }));
    calls.length = 0;
    await handle.dispose();
    await handle.dispose();
    assert.deepEqual(calls.map((c) => c.command), ['terminal_close']);
    assert.deepEqual(calls[0]?.args, {
      owner: 'terminal-pane', project: '/tmp/proj', sessionId: 'term-1-abc',
    });
  });
});

describe('terminalHost pure helpers', () => {
  it('clamps sizes and derives a fit from element pixels', () => {
    assert.deepEqual(clampTerminalSize(0, 9999), { cols: 2, rows: 300 });
    assert.deepEqual(clampTerminalSize(Number.NaN, 24), { cols: 80, rows: 24 });
    assert.deepEqual(terminalSizeForElement(624, 400), { cols: 80, rows: 20 });
    assert.deepEqual(terminalSizeForElement(0, 0), { cols: 80, rows: 24 });
  });

  it('maps poll phases to status without inventing output', () => {
    assert.equal(describeTerminalPoll(null)?.error, true);
    const base = {
      sessionId: 's', shellId: 'zsh', shellPath: '/bin/zsh', visible: true,
      cols: 80, rows: 24, transcriptBytes: 0, droppedProgressChunks: 0,
    } as const;
    assert.equal(describeTerminalPoll({ ...base, phase: 'alive' }), null);
    assert.equal(/exited/.test(describeTerminalPoll({ ...base, phase: 'exited' })?.text ?? ''), true);
    assert.equal(describeTerminalPoll({ ...base, phase: 'closed' })?.error, true);
  });

  it('accumulates output lines keeping the partial tail buffered', () => {
    const first = appendOutputText([], '', 'hello-term\r\nsecond line\r\npartial');
    assert.deepEqual(first.lines, ['hello-term', 'second line']);
    assert.equal(first.rest, 'partial');
    const second = appendOutputText(first.lines, first.rest, ' done\nnext');
    assert.deepEqual(second.lines, ['hello-term', 'second line', 'partial done']);
    assert.equal(second.rest, 'next');
    const ansi = appendOutputText([], '', '\x1b[1m\x1b[32mcolored\x1b[0m plain\r\n');
    assert.deepEqual(ansi.lines, ['colored plain']);
    // PTY redraws: only the segment after the last \r is displayed.
    const redraw = appendOutputText([], '', 'draft\rreadl\rready\n');
    assert.deepEqual(redraw.lines, ['ready']);
  });
});
