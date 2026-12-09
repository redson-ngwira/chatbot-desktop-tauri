// Host-backed queue wiring tests for the Tauri data source:
// queueMessage forwards to `agent_queue_message {sessionId,text}`
// (host length returned, display cache optimistic), a host rejection
// propagates for the composer's fault note (never a thread row), a
// turn-done event and a send settle refresh the display cache from
// `agent_queued_messages`, and a host without the queue commands
// keeps the optimistic cache (refresh failures stay silent).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage, SessionItem } from './data.ts';
import { createTauriDataSource, type TauriInvokeFn, type TauriListenFn } from './tauriDataSource.ts';
import { resetWorkspaceRootForTest } from './workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }
async function flush(): Promise<void> { for (let i = 0; i < 25; i += 1) await Promise.resolve(); }

function makeHost(withQueueCommands = true) {
  const calls: Call[] = [];
  const sessionsData: SessionItem[] = [{ id: 's1', title: 'First', updatedLabel: '1m', status: 'running' }];
  const messagesData: Record<string, ChatMessage[]> = { s1: [] };
  const hostQueue: string[] = [];
  const controls = { queueError: undefined as string | undefined };
  let captured: ((event: { payload: unknown }) => void) | null = null;
  const invoke: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    const sessionId = String(args?.sessionId ?? '');
    switch (command) {
      case 'agent_list_sessions': return sessionsData as unknown as T;
      case 'agent_models': return [] as unknown as T;
      case 'agent_current_dir': return '/home/vincent/projects/chatbot/desktop-tauri' as unknown as T;
      case 'agent_session_messages': return (messagesData[sessionId] ?? []) as unknown as T;
      case 'agent_send_message': {
        const list = messagesData[sessionId] ?? [];
        list.push({ kind: 'assistant', id: 'srv-asst-1', text: 'Server reply' });
        messagesData[sessionId] = list;
        return { status: 'completed' } as unknown as T;
      }
      case 'agent_queue_message': {
        if (!withQueueCommands) break;
        if (controls.queueError) throw new Error(controls.queueError);
        hostQueue.push(String(args?.text ?? ''));
        return hostQueue.length as unknown as T;
      }
      case 'agent_queued_messages': {
        if (!withQueueCommands) break;
        return [...hostQueue] as unknown as T;
      }
      default: break;
    }
    throw new Error(`unexpected command ${command}`);
  };
  const listen: TauriListenFn = async (_eventName, handler) => {
    captured = handler;
    return () => undefined;
  };
  return { calls, controls, hostQueue, invoke, listen, emit: (payload: unknown) => captured?.({ payload }) };
}

function makeSource(host: ReturnType<typeof makeHost>) {
  resetWorkspaceRootForTest();
  return createTauriDataSource({ invoke: host.invoke, listen: host.listen });
}
const queueCalls = (host: ReturnType<typeof makeHost>) =>
  host.calls.filter((c) => c.command === 'agent_queue_message');
const peekCalls = (host: ReturnType<typeof makeHost>) =>
  host.calls.filter((c) => c.command === 'agent_queued_messages');

describe('tauri data source: follow-up queue', () => {
  it('queueMessage calls agent_queue_message, returns the host length, and caches the text', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    const length = await source.queueMessage('s1', '  while you work  ');
    assert.equal(length, 1);
    assert.deepEqual(queueCalls(host).map((c) => c.args), [{ sessionId: 's1', text: 'while you work' }]);
    await flush(); // post-queue peek refresh settles
    assert.deepEqual(source.queuedMessages('s1'), ['while you work']);
    source.dispose();
  });

  it('a rejected queue propagates for a fault note and adds no thread row', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    host.controls.queueError = 'follow-up queue is full (16 messages max)';
    let message = '';
    try {
      await source.queueMessage('s1', 'refused');
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'follow-up queue is full (16 messages max)');
    await flush();
    assert.deepEqual(source.queuedMessages('s1'), []);
    assert.equal(source.messages('s1').some((m) => m.kind === 'assistant'), false);
    source.dispose();
  });

  it('turn-done and send-settle refresh the cache from agent_queued_messages', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    host.hostQueue.push('queued elsewhere');
    host.emit({ type: 'turn-done', sessionId: 's1' });
    await flush();
    assert.deepEqual(source.queuedMessages('s1'), ['queued elsewhere']);
    assert.ok(peekCalls(host).length >= 1);
    const peeksBeforeSend = peekCalls(host).length;
    source.send('s1', 'next turn');
    await flush();
    assert.ok(peekCalls(host).length > peeksBeforeSend); // settle refresh ran (silent under this host)
    source.dispose();
  });

  it('a host without queue commands rejects queueMessage but keeps sends working', async () => {
    const host = makeHost(false);
    const source = makeSource(host);
    await source.ready();
    let message = '';
    try {
      await source.queueMessage('s1', 'nowhere to queue');
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'unexpected command agent_queue_message');
    source.send('s1', 'still sends');
    await flush();
    assert.equal(source.messages('s1').some((m) => m.kind === 'assistant' && m.text === 'Server reply'), true);
    source.dispose();
  });
});
