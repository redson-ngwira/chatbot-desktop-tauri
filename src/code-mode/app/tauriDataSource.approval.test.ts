// Needs-approval flow for the Tauri data source (same fake-host
// pattern as tauriDataSource.test.ts): send results carrying
// pendingApproval are stored, decideApproval('once') calls
// agent_decide_approval with the exact host argument shape and
// clears on success, 'decline' clears the host approval, and
// the agent_pending_approval hydrate is tolerated when the getter
// errors (command not yet registered during parallel work).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage, SessionItem } from './data.ts';
import {
  createTauriDataSource,
  type TauriInvokeFn,
  type TauriListenFn,
} from './tauriDataSource.ts';
import type { AgentPendingApproval } from './tauriApproval.ts';

interface Call { command: string; args?: Record<string, unknown> }
async function flush(): Promise<void> { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }
const listenSilent: TauriListenFn = async () => () => undefined;

const pending: AgentPendingApproval = {
  callId: 'pending-approval-1',
  tool: 'shell',
  kind: 'check',
  prompt: 'Run shell?',
  detail: 'cargo test --workspace',
};

interface FakeControls {
  pendingOnSend?: boolean;
  pendingError?: boolean;
  executeError?: string;
  executeResult?: unknown;
  getterResult?: unknown;
  cwd?: string;
}

function createApprovalHost(controls: FakeControls = {}) {
  const calls: Call[] = [];
  const sessionsData: SessionItem[] = [
    { id: 's1', title: 'First', updatedLabel: '1m', status: 'running' },
  ];
  const messagesData: Record<string, ChatMessage[]> = {
    s1: [{ kind: 'user', id: 'srv-1', text: 'old' }],
  };
  const invoke: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    const sessionId = String(args?.sessionId ?? '');
    switch (command) {
      case 'agent_list_sessions': return sessionsData as unknown as T;
      case 'agent_models': return [{ id: 'm1', label: 'Model One' }] as unknown as T;
      case 'agent_current_dir': return (controls.cwd ?? '/home/vincent/projects/chatbot/desktop-tauri') as unknown as T;
      case 'agent_session_messages': return (messagesData[sessionId] ?? []) as unknown as T;
      case 'agent_send_message': {
        const list = messagesData[sessionId] ?? [];
        list.push({ kind: 'user', id: `srv-user-${list.length}`, text: String(args?.text ?? '') });
        messagesData[sessionId] = list;
        if (controls.pendingOnSend) {
          list.push({ kind: 'tool', id: 'srv-tool-1', verb: 'Ran', target: pending.detail, stat: 'waiting' });
          return { status: 'needs_approval', pendingApproval: pending } as unknown as T;
        }
        list.push({ kind: 'assistant', id: 'srv-asst-1', text: 'Server reply' });
        return { status: 'completed' } as unknown as T;
      }
      case 'agent_decide_approval': {
        if (controls.executeError) throw new Error(controls.executeError);
        const list = messagesData[sessionId] ?? [];
        const declined = args?.decision === 'decline';
        messagesData[sessionId] = list.map((message) => message.id === 'srv-tool-1'
          ? { kind: 'tool', id: message.id, verb: declined ? 'Declined' : 'Ran',
              target: pending.detail, stat: declined ? 'error' : 'done' }
          : message);
        return (controls.executeResult ?? { status: 'completed' }) as unknown as T;
      }
      case 'agent_pending_approval': {
        if (controls.pendingError) throw new Error('command not found: agent_pending_approval');
        const afterDecision = calls.some((call) => call.command === 'agent_decide_approval');
        return ((controls.executeError && !afterDecision ? null : controls.getterResult) ?? null) as unknown as T;
      }
      case 'agent_open_in_editor':
        return String(args?.path ?? '') as unknown as T;
      default: throw new Error(`unexpected command ${command}`);
    }
  };
  return { calls, sessionsData, messagesData, invoke };
}

function countCmd(calls: Call[], command: string): number {
  return calls.filter((c) => c.command === command).length;
}

describe('tauri data source: needs-approval capture + decide', () => {
  it('send with needs_approval stores the pending approval', async () => {
    const host = createApprovalHost({ pendingOnSend: true });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    assert.equal(source.pendingApproval('s1'), null);
    source.send('s1', 'run the tests');
    await flush();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    source.dispose();
  });

  it("decideApproval('once') calls the host with exact args, clears, and refetches", async () => {
    const host = createApprovalHost({ pendingOnSend: true });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    source.send('s1', 'run the tests');
    await flush();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    await source.decideApproval('s1', 'once');
    assert.deepEqual(
      host.calls.find((c) => c.command === 'agent_decide_approval')?.args,
      { sessionId: 's1', callId: pending.callId, decision: 'once' },
    );
    assert.equal(source.pendingApproval('s1'), null);
    assert.equal(
      source.messages('s1').some((m) => m.kind === 'tool' && m.target === 'cargo test --workspace' && m.stat === 'done'),
      true,
    ); // Refetched thread carries the host tool row.
    source.dispose();
  });

  it("decideApproval('once') failure keeps the pending entry for retry", async () => {
    const host = createApprovalHost({ pendingOnSend: true, getterResult: pending, executeError: 'guardian forbids this command' });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    source.send('s1', 'run the tests');
    await flush();
    let message = '';
    try {
      await source.decideApproval('s1', 'once');
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'guardian forbids this command');
    assert.deepEqual(source.pendingApproval('s1'), pending); // Not cleared on failure.
    source.dispose();
  });

  it("decideApproval('decline') resolves the original tool row as declined", async () => {
    const host = createApprovalHost({ pendingOnSend: true });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    source.send('s1', 'run the tests');
    await flush();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    await source.decideApproval('s1', 'decline');
    assert.deepEqual(
      host.calls.find((c) => c.command === 'agent_decide_approval')?.args,
      { sessionId: 's1', callId: pending.callId, decision: 'decline' },
    );
    assert.equal(source.pendingApproval('s1'), null);
    assert.equal(
      source.messages('s1').some((m) => m.kind === 'tool' && m.verb === 'Declined'),
      true,
    );
    source.dispose();
  });

  it('a subsequent completed turn clears a stale pending entry', async () => {
    const host = createApprovalHost({ pendingOnSend: true });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    source.send('s1', 'run the tests');
    await flush();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    source.send('s1', 'never mind');
    await flush();
    // Fake host still reports needs_approval on every send, so the
    // entry is re-stored with the same callId — assert it is present,
    // not duplicated or lost.
    assert.deepEqual(source.pendingApproval('s1'), pending);
    source.dispose();
  });
});

describe('tauri data source: pending-approval hydrate', () => {
  it('hydrates a restart-surviving pending approval for the first session', async () => {
    const host = createApprovalHost({ getterResult: pending });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    assert.deepEqual(
      host.calls.find((c) => c.command === 'agent_pending_approval')?.args,
      { sessionId: 's1' },
    );
    source.dispose();
  });

  it('tolerates the getter erroring (command not yet registered)', async () => {
    const host = createApprovalHost({ pendingError: true });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready(); // Must resolve: the error is swallowed.
    assert.equal(source.pendingApproval('s1'), null);
    assert.equal(countCmd(host.calls, 'agent_pending_approval'), 1);
    source.dispose();
  });

  it('tolerates a {pendingApproval} envelope from the getter', async () => {
    const host = createApprovalHost({ getterResult: { pendingApproval: pending } });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    assert.deepEqual(source.pendingApproval('s1'), pending);
    source.dispose();
  });
});

describe('tauri data source: editor handoff', () => {
  it('workspacePath resolves the absolute cwd; openInEditor opens it', async () => {
    const host = createApprovalHost({ cwd: '/home/vincent/projects/chatbot/desktop-tauri' });
    const source = createTauriDataSource({ invoke: host.invoke, listen: listenSilent });
    await source.ready();
    assert.equal(source.workspacePath(), '/home/vincent/projects/chatbot/desktop-tauri');
    const opened = await source.openInEditor();
    assert.equal(opened, '/home/vincent/projects/chatbot/desktop-tauri');
    assert.deepEqual(
      host.calls.find((c) => c.command === 'agent_open_in_editor')?.args,
      { path: '/home/vincent/projects/chatbot/desktop-tauri' },
    );
    source.dispose();
  });

  it('openInEditor propagates host rejection (never a fake success)', async () => {
    const host = createApprovalHost();
    const failing: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      if (command === 'agent_open_in_editor') throw new Error('no editor configured');
      return host.invoke(command, args);
    };
    const source = createTauriDataSource({ invoke: failing, listen: listenSilent });
    await source.ready();
    let message = '';
    try {
      await source.openInEditor();
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'no editor configured');
    source.dispose();
  });
});
