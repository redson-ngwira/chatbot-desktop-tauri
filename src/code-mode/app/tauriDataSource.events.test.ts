import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage, SessionItem } from './data.ts';
import { createDefaultDataSource, createDefaultDataSourceOnce, createTauriDataSource, isTauriEnvironment, type TauriInvokeFn, type TauriListenFn } from './tauriDataSource.ts';
import { resetWorkspaceRootForTest } from './workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }
interface Deferred<T> { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void }
function makeDeferred<T>(): Deferred<T> {
  let resolveFn: (v: T) => void = () => undefined;
  let rejectFn: (e: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => { resolveFn = res; rejectFn = rej; });
  return { promise, resolve: (v) => resolveFn(v), reject: (e) => rejectFn(e) };
}
async function flush(): Promise<void> { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }
interface FakeHost {
  calls: Call[]; listenEvents: string[]; sessionsData: SessionItem[]; messagesData: Record<string, ChatMessage[]>;
  modelsData: { id: string; label: string; facts?: string; unavailable?: string }[];
  controls: { createGate?: Deferred<SessionItem>; forkGate?: Deferred<SessionItem | null>; sendError?: string; unlistenCalls: number; modelsFailOnce?: boolean; folderError?: boolean };
  invoke: TauriInvokeFn; listen: TauriListenFn; emit(payload: unknown): void;
}
function countCmd(host: FakeHost, command: string): number { return host.calls.filter((c) => c.command === command).length; }
function createFakeHost(): FakeHost {
  const calls: Call[] = [];
  const listenEvents: string[] = []; const controls: FakeHost['controls'] = { unlistenCalls: 0 };
  const sessionsData: SessionItem[] = [{ id: 's1', title: 'First', updatedLabel: '1m', status: 'running' }, { id: 's2', title: 'Second', updatedLabel: '2m', status: 'done' }];
  const messagesData: Record<string, ChatMessage[]> = { s1: [{ kind: 'user', id: 'srv-1', text: 'old' }], s2: [{ kind: 'assistant', id: 'srv-2', text: 'second thread' }] };
  const modelsData = [{ id: 'm1', label: 'Model One', facts: 'Fast' }];
  let captured: ((event: { payload: unknown }) => void) | null = null;
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    const sessionId = String(args?.sessionId ?? '');
    switch (command) {
      case 'agent_list_sessions': return sessionsData as unknown as T;
      case 'agent_models': {
        if (controls.modelsFailOnce) { controls.modelsFailOnce = false; throw new Error('models boom'); }
        return modelsData as unknown as T;
      }
      case 'agent_current_dir':
        if (controls.folderError) throw new Error('no cwd');
        return '/home/vincent/projects/chatbot/desktop-tauri' as unknown as T;
      case 'agent_session_messages': return (messagesData[sessionId] ?? []) as unknown as T;
      case 'agent_create_session': {
        if (controls.createGate) return controls.createGate.promise as unknown as T;
        const item: SessionItem = { id: 'srv-new', title: String(args?.title ?? 'New chat'), updatedLabel: 'now', status: 'done', ...(typeof args?.root === 'string' ? { root: args.root } : {}) };
        sessionsData.unshift(item);
        messagesData[item.id] = [];
        return item as unknown as T;
      }
      case 'agent_send_message': {
        if (controls.sendError) throw new Error(controls.sendError);
        const list = messagesData[sessionId] ?? [];
        list.push({ kind: 'user', id: `srv-user-${list.length}`, text: String(args?.text ?? '') });
        list.push({ kind: 'assistant', id: 'srv-asst-1', text: 'Server reply' });
        messagesData[sessionId] = list;
        return { status: 'completed' } as unknown as T;
      }
      case 'agent_fork_session': {
        if (controls.forkGate) return controls.forkGate.promise as unknown as T;
        const src = sessionsData.find((s) => s.id === sessionId);
        if (!src) return null as unknown as T;
        const item: SessionItem = { id: 'srv-fork', title: `Copy of ${src.title}`, updatedLabel: 'now', status: 'done', ...(src.root !== undefined ? { root: src.root } : {}) };
        sessionsData.unshift(item);
        messagesData[item.id] = (messagesData[sessionId] ?? []).map((m) => ({ ...m }));
        return item as unknown as T;
      }
      case 'agent_rename_session': { const s = sessionsData.find((x) => x.id === sessionId); if (s && typeof args?.title === 'string') s.title = args.title; return true as unknown as T; }
      case 'agent_set_session_pinned': { const s = sessionsData.find((x) => x.id === sessionId); if (s) s.pinned = args?.pinned === true; return true as unknown as T; }
      case 'agent_set_session_unread': { const s = sessionsData.find((x) => x.id === sessionId); if (s) s.unread = args?.unread === true; return true as unknown as T; }
      case 'agent_delete_session': {
        const idx = sessionsData.findIndex((s) => s.id === sessionId);
        if (idx >= 0) sessionsData.splice(idx, 1);
        return true as unknown as T;
      }
      case 'agent_cancel_turn': return true as unknown as T;
      default: throw new Error(`unexpected command ${command}`);
    }
  };
  const listen: TauriListenFn = async (eventName, handler) => {
    listenEvents.push(eventName);
    captured = handler;
    return () => { controls.unlistenCalls += 1; };
  };
  return { calls, listenEvents, sessionsData, messagesData, modelsData, controls, invoke, listen, emit: (payload) => { captured?.({ payload }); } };
}
function makeSource(host: FakeHost) {
  resetWorkspaceRootForTest(); // fresh workspace store per source (shared singleton)
  return createTauriDataSource({ invoke: host.invoke, listen: host.listen });
}

describe('tauri data source: events / dispose / default factory', () => {
  it('agent://event message+tool-update upsert, delta appends, dispose unlistens once', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    assert.deepEqual(host.listenEvents, ['agent://event']);
    host.emit({ type: 'message', sessionId: 's1', message: { kind: 'assistant', id: 'ev-1', text: 'via event' } });
    assert.deepEqual(source.messages('s1'), [{ kind: 'assistant', id: 'ev-1', text: 'via event' }]);
    host.emit({ type: 'assistant-delta', sessionId: 's1', messageId: 'ev-1', text: ' more' });
    const afterDelta = source.messages('s1');
    assert.equal(afterDelta.length, 1);
    if (afterDelta[0]?.kind === 'assistant') assert.equal(afterDelta[0].text, 'via event more');
    else throw new Error('delta did not append to assistant');
    host.emit({ type: 'message', sessionId: 's1', message: { kind: 'assistant', id: 'ev-1', text: 'replaced' } });
    assert.equal(source.messages('s1').length, 1); // Same id upserts, no duplicate.
    host.emit({ type: 'tool-update', sessionId: 's1', message: { kind: 'tool', id: 'ev-2', verb: 'Ran', target: 'tests' } });
    assert.equal(source.messages('s1').length, 2);
    await flush(); // Let the listen registration settle before dispose.
    source.dispose();
    assert.equal(host.controls.unlistenCalls, 1);
    source.dispose();
    assert.equal(host.controls.unlistenCalls, 1);
  });

  it('default factory falls back to the mock without Tauri globals', async () => {
    assert.equal(isTauriEnvironment(false), false);
    assert.equal(isTauriEnvironment(true), true);
    const source = createDefaultDataSource();
    assert.equal(source.folderName(), 'nsx');
    assert.equal(source.sessions()[0]?.id, 'general-chat');
    await source.ready();
    source.dispose();
    assert.equal(createDefaultDataSourceOnce(), createDefaultDataSourceOnce());
  });
});
