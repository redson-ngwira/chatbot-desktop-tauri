// Host-cancel tests for the Tauri data source (split from
// tauriDataSource.test.ts for the file-size ratchet): cancel() must ask
// the host (`agent_cancel_turn {sessionId}`) while the original request
// settles, and a host failure must surface as formatted
// fault text only — raw command prose never reaches the thread.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage, SessionItem } from './data.ts';
import { createTauriDataSource, type TauriInvokeFn, type TauriListenFn } from './tauriDataSource.ts';
import { resetWorkspaceRootForTest } from './workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }
async function flush(): Promise<void> { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }

function makeHost() {
  const calls: Call[] = [];
  const sessionsData: SessionItem[] = [{ id: 's1', title: 'First', updatedLabel: '1m', status: 'running' }];
  const messagesData: Record<string, ChatMessage[]> = { s1: [] };
  const controls = { cancelError: undefined as string | undefined, sendGate: false };
  let releaseSend: (() => void) | null = null;
  const invoke: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    const sessionId = String(args?.sessionId ?? '');
    switch (command) {
      case 'agent_list_sessions': return sessionsData as unknown as T;
      case 'agent_models': return [] as unknown as T;
      case 'agent_current_dir': return '/home/vincent/projects/chatbot/desktop-tauri' as unknown as T;
      case 'agent_session_messages': return (messagesData[sessionId] ?? []) as unknown as T;
      case 'agent_send_message': {
        if (controls.sendGate) await new Promise<void>((resolve) => { releaseSend = resolve; });
        const list = messagesData[sessionId] ?? [];
        list.push({ kind: 'assistant', id: 'srv-asst-1', text: 'Server reply' });
        messagesData[sessionId] = list;
        return { status: 'completed' } as unknown as T;
      }
      case 'agent_cancel_turn': {
        if (controls.cancelError) throw new Error(controls.cancelError);
        return true as unknown as T;
      }
      default: throw new Error(`unexpected command ${command}`);
    }
  };
  const listen: TauriListenFn = async () => () => undefined;
  return { calls, controls, invoke, listen, releaseSend: () => releaseSend?.() };
}

function makeSource(host: ReturnType<typeof makeHost>) {
  resetWorkspaceRootForTest();
  return createTauriDataSource({ invoke: host.invoke, listen: host.listen });
}

describe('tauri data source: cancel', () => {
  it('cancel calls agent_cancel_turn {sessionId} and waits for the active send', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    host.controls.sendGate = true;
    source.send('s1', 'long turn');
    await flush();
    assert.equal(source.isSending('s1'), true);
    source.cancel('s1');
    assert.equal(source.isSending('s1'), true);
    assert.deepEqual(
      host.calls.find((c) => c.command === 'agent_cancel_turn')?.args,
      { sessionId: 's1' },
    );
    await flush();
    // No failure row on a successful host cancel.
    assert.equal(source.messages('s1').some((m) => m.kind === 'assistant' && m.text.includes('Cancel failed')), false);
    host.releaseSend();
    await flush();
    assert.equal(source.isSending('s1'), false);
    source.dispose();
  });

  it('a failed host cancel surfaces formatted fault text only, never raw prose', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    host.controls.cancelError = 'sandbox secret-token prose 12345';
    source.cancel('s1');
    await flush();
    const msgs = source.messages('s1');
    const last = msgs[msgs.length - 1];
    assert.equal(last?.kind, 'assistant');
    if (last?.kind === 'assistant') {
      assert.equal(last.text, 'Cancel failed: The sandbox is unavailable. Try again later.');
      assert.equal(last.text.includes('secret-token'), false);
      assert.equal(last.text.includes('12345'), false);
    }
    source.dispose();
  });
});
