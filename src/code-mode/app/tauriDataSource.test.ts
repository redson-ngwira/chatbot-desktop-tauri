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

describe('tauri data source: lazy hydrate', () => {
  it('ready() fills sessions, models, first thread; other threads fetch lazily', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    let fired = 0; const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { dispatchEvent: () => { fired += 1; return true; } };
    assert.deepEqual(source.sessions(), []); // Sync cache before hydrate settles.
    assert.equal(source.folderName(), 'Workspace');
    await source.ready();
    assert.equal(source.folderName(), 'desktop-tauri'); // Leaf of agent_current_dir.
    assert.equal(fired >= 1, true); // Hydrate notifies (sessions/models/folder/first thread).
    assert.deepEqual(source.sessions().map((s) => s.id), ['s1', 's2']);
    assert.deepEqual(source.models(), [{ id: 'm1', label: 'Model One', facts: 'Fast' }]);
    assert.equal(countCmd(host, 'agent_models'), 1); // Success: models() never retries.
    assert.deepEqual(source.messages('s1'), [{ kind: 'user', id: 'srv-1', text: 'old' }]);
    assert.equal(countCmd(host, 'agent_list_sessions'), 1);
    fired = 0;
    source.messages('s2');
    await flush();
    assert.equal(fired >= 1, true); // Lazy thread fetch notifies -> rerender (blank-thread fix).
    assert.deepEqual(source.messages('s2'), [{ kind: 'assistant', id: 'srv-2', text: 'second thread' }]);
    source.sessions().pop();
    assert.equal(source.sessions().length, 2); // Copies, not the cache.
    (globalThis as { window?: unknown }).window = prevWin;
    source.dispose();
  });
  it('models failure retries once in flight via models(); folder failure keeps Workspace', async () => {
    const host = createFakeHost(); host.controls.modelsFailOnce = true; host.controls.folderError = true;
    const source = makeSource(host); await source.ready();
    assert.equal(source.folderName(), 'Workspace');
    assert.deepEqual(source.models(), []); source.models(); source.models();
    assert.equal(countCmd(host, 'agent_models'), 2); // Initial fail + exactly one retry in flight.
    await flush();
    assert.deepEqual(source.models(), [{ id: 'm1', label: 'Model One', facts: 'Fast' }]);
    assert.equal(countCmd(host, 'agent_models'), 2); // Success: no further retry.
    source.dispose();
  });
});

describe('tauri data source: create / send', () => {
  it('createSession shows pending-1 then reconciles the server id', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    host.controls.createGate = makeDeferred<SessionItem>();
    const created = source.createSession();
    assert.equal(created.id, 'pending-1');
    assert.equal(source.sessions()[0]?.id, 'pending-1');
    assert.equal(source.sessions()[0]?.title, 'New chat');
    // Creation binds the resolved workspace root (folder grouping).
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_create_session')?.args, { title: 'New chat', root: '/home/vincent/projects/chatbot/desktop-tauri' });
    source.send('pending-1', 'early hello');
    assert.equal(countCmd(host, 'agent_send_message'), 0); // waits for the real id
    host.controls.createGate.resolve({ id: 'srv-new', title: 'New chat', updatedLabel: 'now', status: 'done' });
    await flush();
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_send_message')?.args, { sessionId: 'srv-new', text: 'early hello', cwd: '/home/vincent/projects/chatbot/desktop-tauri' });
    assert.equal(source.messages('srv-new').some((m) => m.kind === 'assistant'), true);
    assert.equal(source.sessions()[0]?.id, 'srv-new');
    assert.equal(source.sessions().some((s) => s.id === 'pending-1'), false);
    source.dispose();
  });
  it('send appends the local user message, then server refresh replaces it', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    source.send('s1', '  hello server  ');
    const local = source.messages('s1');
    assert.deepEqual(local[local.length - 1], { kind: 'user', id: 'user-1-local', text: 'hello server' });
    await flush();
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_send_message')?.args, { sessionId: 's1', text: 'hello server', cwd: '/home/vincent/projects/chatbot/desktop-tauri' });
    const after = source.messages('s1');
    assert.equal(after.some((m) => m.id === 'user-1-local'), false);
    const last = after[after.length - 1];
    assert.equal(last?.kind, 'assistant');
    if (last?.kind === 'assistant') assert.equal(last.text, 'Server reply');
    source.dispose();
  });

  it('send rejection appends an honest error row; blank send is a no-op', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    source.send('s1', '   ');
    assert.equal(countCmd(host, 'agent_send_message'), 0);
    host.controls.sendError = 'boom';
    source.send('s1', 'hi');
    await flush();
    const msgs = source.messages('s1');
    assert.equal(msgs.some((m) => m.kind === 'user' && m.text === 'hi'), true);
    const last = msgs[msgs.length - 1];
    assert.equal(last?.kind, 'assistant');
    if (last?.kind === 'assistant') assert.equal(last.text, 'Send failed: Something went wrong. Try again.'); // fault text only: raw 'boom' prose never shown
    source.dispose();
  });
  it('send forwards the model and mode; isSending/cancel track the turn', async () => {
    const host = createFakeHost(); const source = makeSource(host); await source.ready();
    source.send('s1', 'with model', { model: 'auto/best-free', mode: 'plan', attachmentIds: ['u1'] });
    assert.equal(source.isSending('s1'), true); await flush();
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_send_message')?.args, { sessionId: 's1', text: 'with model', cwd: '/home/vincent/projects/chatbot/desktop-tauri', model: 'auto/best-free', mode: 'plan' });
    assert.equal(source.isSending('s1'), false);
    source.send('s1', 'again'); assert.equal(source.isSending('s1'), true);
    source.cancel('s1');
    await flush();
    assert.equal(source.isSending('s1'), false);
    source.dispose();
  });

  it('send settle dispatches the data-changed window event', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    let fired = 0;
    const prev = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { dispatchEvent: () => { fired += 1; return true; } };
    try {
      source.send('s1', 'ping');
      await flush();
    } finally {
      (globalThis as { window?: unknown }).window = prev;
    }
    assert.equal(fired >= 1, true);
    source.dispose();
  });
});

describe('tauri data source: overflow mutations', () => {
  it('rename blank is a no-op with no invoke; rename/pin/unread update cache + host', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    source.renameSession('s1', '   ');
    assert.equal(source.sessions().find((s) => s.id === 's1')?.title, 'First');
    assert.equal(countCmd(host, 'agent_rename_session'), 0);
    source.renameSession('s1', '  Renamed  ');
    assert.equal(source.sessions().find((s) => s.id === 's1')?.title, 'Renamed');
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_rename_session')?.args, { sessionId: 's1', title: 'Renamed' });
    source.setPinned('s2', true);
    assert.equal(source.sessions().find((s) => s.id === 's2')?.pinned, true);
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_set_session_pinned')?.args, { sessionId: 's2', pinned: true });
    source.setUnread('s1', true);
    assert.equal(source.sessions().find((s) => s.id === 's1')?.unread, true);
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_set_session_unread')?.args, { sessionId: 's1', unread: true });
    source.dispose();
  });

  it('fork shows an optimistic copy then reconciles; missing fork is null', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    assert.equal(source.forkSession('missing'), null);
    assert.equal(countCmd(host, 'agent_fork_session'), 0);
    host.controls.forkGate = makeDeferred<SessionItem | null>();
    const fork = source.forkSession('s1');
    if (fork === null) throw new Error('fork missing');
    assert.equal(fork.id, 'pending-fork-1');
    assert.equal(fork.title, 'Copy of First');
    assert.equal(source.sessions()[0]?.id, 'pending-fork-1');
    assert.deepEqual(source.messages(fork.id), source.messages('s1'));
    host.controls.forkGate.resolve({ id: 'srv-fork', title: 'Copy of First', updatedLabel: 'now', status: 'done' });
    await flush();
    assert.equal(source.sessions()[0]?.id, 'srv-fork');
    source.dispose();
  });

  it('archive removes cache session and messages, and invokes the host', async () => {
    const host = createFakeHost();
    const source = makeSource(host);
    await source.ready();
    await source.deleteSession?.('s2');
    assert.equal(source.sessions().some((s) => s.id === 's2'), false);
    assert.deepEqual(source.messages('s2'), []);
    assert.deepEqual(host.calls.find((c) => c.command === 'agent_delete_session')?.args, { sessionId: 's2' });
    await flush();
    assert.deepEqual(source.messages('s2'), []);
    source.dispose();
  });
});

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
