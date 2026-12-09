// Folder-binding tests for the Tauri data source (split from
// tauriDataSource.test.ts for the file-size ratchet): creation binds
// the selected workspace root, explicit roots override it, and the
// first send derives a default session's title optimistically.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage, SessionItem } from './data.ts';
import { createTauriDataSource, type TauriInvokeFn, type TauriListenFn } from './tauriDataSource.ts';
import { resetWorkspaceRootForTest } from './workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }
async function flush(): Promise<void> { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }

function makeHost() {
  const calls: Call[] = [];
  const sessionsData: SessionItem[] = [];
  const messagesData: Record<string, ChatMessage[]> = {};
  const invoke: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    const sessionId = String(args?.sessionId ?? '');
    switch (command) {
      case 'agent_list_sessions': return sessionsData as unknown as T;
      case 'agent_models': return [] as unknown as T;
      case 'agent_current_dir': return '/home/vincent/projects/chatbot/desktop-tauri' as unknown as T;
      case 'agent_session_messages': return (messagesData[sessionId] ?? []) as unknown as T;
      case 'agent_create_session': {
        const item: SessionItem = {
          id: 'srv-new', title: String(args?.title ?? 'New chat'), updatedLabel: 'now', status: 'done',
          ...(typeof args?.root === 'string' ? { root: args.root } : {}),
        };
        sessionsData.unshift(item); messagesData[item.id] = [];
        return item as unknown as T;
      }
      case 'agent_send_message': {
        const list = messagesData[sessionId] ?? [];
        list.push({ kind: 'assistant', id: 'srv-asst-1', text: 'Server reply' });
        messagesData[sessionId] = list;
        return { status: 'completed' } as unknown as T;
      }
      default: throw new Error(`unexpected command ${command}`);
    }
  };
  const listen: TauriListenFn = async () => () => undefined;
  return { calls, sessionsData, invoke, listen };
}

function makeSource(host: ReturnType<typeof makeHost>) {
  resetWorkspaceRootForTest();
  return createTauriDataSource({ invoke: host.invoke, listen: host.listen });
}

describe('tauri data source: workspace root binding', () => {
  it('createSessionInRoot binds explicit roots and null stays rootless', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    const bound = source.createSessionInRoot?.('/work/cke');
    assert.equal(bound?.root, '/work/cke');
    assert.equal(source.sessions()[0]?.root, '/work/cke');
    const rootless = source.createSessionInRoot?.(null);
    assert.equal(rootless?.root, undefined);
    const createArgs = host.calls.filter((c) => c.command === 'agent_create_session').map((c) => c.args);
    assert.deepEqual(createArgs[0], { title: 'New chat', root: '/work/cke' });
    assert.deepEqual(createArgs[1], { title: 'New chat' });
    source.dispose();
  });

  it('send derives the title of a default-titled session optimistically', async () => {
    const host = makeHost();
    const source = makeSource(host);
    await source.ready();
    const created = source.createSession();
    await flush();
    const realId = source.sessions()[0]?.id ?? created.id;
    source.send(realId, 'why is the sidebar flat?');
    assert.equal(source.sessions().find((s) => s.id === realId)?.title, 'why is the sidebar flat?');
    // Creation also bound the resolved workspace root.
    assert.equal(source.sessions().find((s) => s.id === realId)?.root, '/home/vincent/projects/chatbot/desktop-tauri');
    source.dispose();
  });
});
