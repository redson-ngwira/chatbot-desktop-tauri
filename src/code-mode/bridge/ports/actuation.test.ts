// B-U3 port fixtures: ticket path ONLY — the only commands ever
// invoked are code_prepare_tool/code_execute_tool; terminal_write
// and any direct actuation command are never referenced.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  agentPtyToolCall,
  browserActionToolCall,
  executeBrowserAction,
  prepareAgentPtyTool,
  prepareBrowserAction,
} from './actuation.ts';

type Call = { command: string; args: Record<string, unknown> };

function recorder(result: unknown) {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: args ?? {} });
    return result as T;
  };
  return { calls, invoke };
}

describe('actuation port rides the ticket path only', () => {
  it('browser prepare/execute invoke only code_prepare_tool/code_execute_tool', async () => {
    const prep = recorder({ ticketId: 't1' });
    const prepared = await prepareBrowserAction(
      { callId: 'c1', action: { kind: 'navigate', url: 'http://localhost:5173/' } },
      prep.invoke,
    );
    assert.equal(prepared.ticketId, 't1');
    assert.deepEqual(prep.calls.map((c) => c.command), ['code_prepare_tool']);
    assert.equal(prep.calls[0].args['name'], 'browser_action');

    const exec = recorder({ ok: true });
    await executeBrowserAction({ ticketId: 't1' }, exec.invoke);
    assert.deepEqual(exec.calls.map((c) => c.command), ['code_execute_tool']);
    for (const c of [...prep.calls, ...exec.calls]) {
      assert.ok(!c.command.includes('terminal'), c.command);
      assert.ok(!c.command.includes('actuat'), c.command);
    }
  });

  it('agent PTY prepare is ticketed and the model never reaches terminal_write', async () => {
    const prep = recorder({ ticketId: 't2' });
    await prepareAgentPtyTool(
      { callId: 'c2', tool: 'agent_pty_send', arguments: { session: 's1', input: 'echo hi' } },
      prep.invoke,
    );
    assert.deepEqual(prep.calls.map((c) => c.command), ['code_prepare_tool']);
    assert.equal(prep.calls[0].args['name'], 'agent_pty_send');
  });

  it('off-enum actions and unknown PTY tools refuse client-side before any invoke', () => {
    const refused = (fn: () => unknown): boolean => {
      try {
        fn();
        return false;
      } catch {
        return true;
      }
    };
    assert.ok(refused(() => browserActionToolCall({ kind: 'evaluate', code: 'alert(1)' } as never)));
    assert.ok(refused(() => agentPtyToolCall('terminal_write' as never, {})));
    assert.equal(browserActionToolCall({ kind: 'snapshot' }).name, 'browser_action');
    assert.equal(agentPtyToolCall('agent_pty_read', { session: 's' }).name, 'agent_pty_read');
  });
});
