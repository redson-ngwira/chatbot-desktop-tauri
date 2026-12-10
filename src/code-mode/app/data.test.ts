import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMockDataSource, deriveSessionTitle, mockDataSource } from './data.ts';
import { resetWorkspaceRootForTest, setWorkspaceRoot } from './workspaceRoot.ts';

describe('mock data source: sessions (screenshot fixtures)', () => {
  it('leads with General chat, 1m, running', () => {
    const source = createMockDataSource();
    const sessions = source.sessions();
    assert.equal(sessions[0].id, 'general-chat');
    assert.equal(sessions[0].title, 'General chat');
    assert.equal(sessions[0].updatedLabel, '1m');
    assert.equal(sessions[0].status, 'running');
    assert.ok(sessions.length >= 4);
  });

  it('folderName mirrors the nsx repository in the screenshots', () => {
    assert.equal(createMockDataSource().folderName(), 'nsx');
  });

  it('sessions() returns copies, not the internal list', () => {
    const source = createMockDataSource();
    source.sessions().pop();
    assert.equal(source.sessions().length, 5);
  });

  it('dummy-data-canvas sits at index 1 with the /canvas thread and artifact card', () => {
    const source = createMockDataSource();
    assert.deepEqual(source.sessions()[1], {
      id: 'dummy-data-canvas',
      title: 'Dummy data canvas',
      updatedLabel: '1m',
      status: 'running',
    });
    const messages = source.messages('dummy-data-canvas');
    assert.deepEqual(messages[0], {
      kind: 'user',
      id: 'dc-1',
      text: '/canvas Make me a canvas that has dammy data',
    });
    assert.equal(messages[1].kind, 'assistant');
    if (messages[1].kind === 'assistant') assert.equal(messages[1].thoughtLabel, 'Thought 1s');
    assert.deepEqual(messages[2], { kind: 'tool', id: 'dc-3', verb: 'Exploring', target: '3 files' });
    assert.equal(messages[3].kind, 'tool');
    if (messages[3].kind === 'tool') {
      assert.equal(messages[3].verb, 'Searched files');
      assert.equal(messages[3].target, '*.d.ts in sdk');
      assert.equal(messages[3].files?.length, 10);
      assert.equal(messages[3].files?.[0], 'form-primitives.d.ts');
    }
    assert.equal(messages[4].kind, 'assistant');
    if (messages[4].kind === 'assistant') {
      assert.ok(messages[4].text.startsWith('**GateGuard facts**'));
      assert.ok(messages[4].text.includes('**0 files**'));
    }
    assert.equal(messages[5].kind, 'assistant');
    if (messages[5].kind === 'assistant') {
      assert.ok(messages[5].text.includes('[Storefront overview](canvas://storefront)'));
    }
    assert.deepEqual(messages[6], {
      kind: 'canvas-artifact',
      id: 'dc-6',
      title: 'Dummy Data Demo',
      file: 'dummy-data-demo.canvas.tsx',
    });
  });
});

describe('mock data source: general-chat messages', () => {
  it('opens with the hello exchange and Thought briefly label', () => {
    const messages = createMockDataSource().messages('general-chat');
    assert.deepEqual(messages[0], { kind: 'user', id: 'gc-1', text: 'hello' });
    const reply = messages[1];
    assert.equal(reply.kind, 'assistant');
    if (reply.kind === 'assistant') {
      assert.equal(reply.text, 'Hello! How can I help you today?');
      assert.equal(reply.thoughtLabel, 'Thought briefly');
    }
  });

  it('carries the Edited +88 tool row with a green diff sample', () => {
    const messages = createMockDataSource().messages('general-chat');
    const edited = messages.find((m) => m.kind === 'tool' && m.verb === 'Edited');
    if (edited === undefined || edited.kind !== 'tool') throw new Error('Edited tool row missing');
    assert.equal(edited.target, 'test_strategies.py');
    assert.equal(edited.stat, '+88');
    assert.ok(edited.diff !== undefined && edited.diff.length > 0);
    assert.equal(edited.diff?.[0].kind, 'add');
  });

  it('carries the Ran tool row and the MT5 Forex Bot plan card', () => {
    const messages = createMockDataSource().messages('general-chat');
    const ran = messages.find((m) => m.kind === 'tool' && m.verb === 'Ran');
    if (ran === undefined || ran.kind !== 'tool') throw new Error('Ran tool row missing');
    assert.equal(ran.target, 'Create venv, install deps, run tests');
    const plan = messages.find((m) => m.kind === 'plan');
    assert.deepEqual(plan, {
      kind: 'plan',
      id: 'gc-6',
      title: 'MT5 Forex Bot',
      summary: 'Three switchable strategies (EMA crossover, RSI mean reversion, Bollinger breakout) behind one shared risk manager.',
    });
  });

  it('other sessions have small fixture sets; unknown ids are empty', () => {
    const source = createMockDataSource();
    assert.ok(source.messages('fix-pytest-imports').length >= 2);
    assert.deepEqual(source.messages('no-such-session'), []);
  });
});

describe('mock data source: send / createSession / models', () => {
  it('send appends a user message and a canned Thought briefly reply', () => {
    const source = createMockDataSource();
    const before = source.messages('general-chat').length;
    source.send('general-chat', '  Run the tests again  ');
    const after = source.messages('general-chat');
    assert.equal(after.length, before + 2);
    assert.deepEqual(after[before], { kind: 'user', id: after[before].id, text: 'Run the tests again' });
    const reply = after[before + 1];
    assert.equal(reply.kind, 'assistant');
    if (reply.kind === 'assistant') assert.equal(reply.thoughtLabel, 'Thought briefly');
  });

  it('send ignores blank text and returns isolated message copies', () => {
    const source = createMockDataSource();
    const before = source.messages('general-chat').length;
    source.send('general-chat', '   ');
    assert.equal(source.messages('general-chat').length, before);
    source.messages('general-chat').pop();
    assert.equal(source.messages('general-chat').length, before);
  });

  it('createSession prepends a fresh unique session with no messages', () => {
    const source = createMockDataSource();
    const first = source.createSession();
    const second = source.createSession();
    assert.notEqual(first.id, second.id);
    assert.equal(source.sessions()[0].id, second.id);
    assert.deepEqual(source.messages(first.id), []);
  });

  it('models include auto/best-free and an unavailable-flagged entry', () => {
    const models = createMockDataSource().models();
    assert.equal(models[0].id, 'auto/best-free');
    assert.ok(models.some((m) => m.unavailable !== undefined));
  });

  it('exported mockDataSource satisfies the same surface', () => {
    assert.equal(mockDataSource.sessions()[0].title, 'General chat');
    assert.equal(mockDataSource.folderName(), 'nsx');
  });
});

describe('overflow-menu mutations (pin/rename/unread/fork/archive)', () => {
  it('setPinned flips the pinned flag', () => {
    const source = createMockDataSource();
    source.setPinned('fix-pytest-imports', true);
    assert.equal(source.sessions().find((s) => s.id === 'fix-pytest-imports')?.pinned, true);
    source.setPinned('general-chat', false);
    assert.equal(source.sessions().find((s) => s.id === 'general-chat')?.pinned, false);
  });

  it('renameSession trims and ignores blank titles', () => {
    const source = createMockDataSource();
    source.renameSession('general-chat', '  Renamed chat  ');
    assert.equal(source.sessions()[0].title, 'Renamed chat');
    source.renameSession('general-chat', '   ');
    assert.equal(source.sessions()[0].title, 'Renamed chat');
  });

  it('setUnread toggles the unread flag', () => {
    const source = createMockDataSource();
    source.setUnread('general-chat', true);
    assert.equal(source.sessions()[0].unread, true);
    source.setUnread('general-chat', false);
    assert.equal(source.sessions()[0].unread, false);
  });

  it('forkSession copies messages under a Copy title', () => {
    const source = createMockDataSource();
    const fork = source.forkSession('general-chat');
    if (fork === null) throw new Error('fork missing');
    assert.equal(fork.title, 'Copy of General chat');
    assert.equal(source.messages(fork.id).length, source.messages('general-chat').length);
    assert.equal(source.forkSession('missing'), null);
  });

  it('create binds the workspace root, forks inherit it, explicit null stays rootless', () => {
    resetWorkspaceRootForTest();
    const source = createMockDataSource();
    const rootless = source.createSession();
    assert.equal(rootless.root, undefined);
    setWorkspaceRoot('/work/cke');
    const bound = source.createSession();
    assert.equal(bound.root, '/work/cke');
    const fork = source.forkSession(bound.id);
    assert.equal(fork?.root, '/work/cke');
    assert.equal(typeof source.createSessionInRoot, 'function');
    const explicit = source.createSessionInRoot?.(null);
    assert.equal(explicit?.root, undefined);
    resetWorkspaceRootForTest();
  });

  it('first send derives the title and binds the root; named sessions keep titles', () => {
    resetWorkspaceRootForTest();
    setWorkspaceRoot('/work/nsx');
    const source = createMockDataSource();
    const fresh = source.createSessionInRoot!(null);
    assert.equal(fresh.root, undefined);
    source.send(fresh.id, '  fix   the sidebar  ');
    const after = source.sessions().find((s) => s.id === fresh.id);
    assert.equal(after?.title, 'fix the sidebar');
    assert.equal(after?.root, '/work/nsx');
    source.send('general-chat', 'a follow-up message');
    assert.equal(source.sessions().find((s) => s.id === 'general-chat')?.title, 'General chat');
    resetWorkspaceRootForTest();
  });

  it('deriveSessionTitle collapses whitespace and caps at 48 chars', () => {
    assert.equal(deriveSessionTitle('  a   b\n c '), 'a b c');
    assert.equal(deriveSessionTitle('   '), null);
    const long = deriveSessionTitle('x'.repeat(60));
    assert.equal(long && [...long].length, 49);
    assert.ok(long?.endsWith('…'));
  });

  it('archiveSession removes the session and its messages', () => {
    const source = createMockDataSource();
    source.archiveSession('general-chat');
    assert.equal(source.sessions().some((s) => s.id === 'general-chat'), false);
    assert.deepEqual(source.messages('general-chat'), []);
  });

  it('preview queue appends trimmed texts per session, removes by index, drops on archive', async () => {
    const source = createMockDataSource();
    assert.equal(await source.queueMessage?.('general-chat', '  later  '), 1);
    assert.equal(await source.queueMessage?.('general-chat', 'second'), 2);
    assert.equal(await source.queueMessage?.('general-chat', '   '), 2); // blank refused (pure logic)
    assert.deepEqual(source.queuedMessages?.('general-chat'), ['later', 'second']);
    assert.equal(source.removeQueuedMessage?.('general-chat', 0), true);
    assert.deepEqual(source.queuedMessages?.('general-chat'), ['second']);
    assert.equal(source.removeQueuedMessage?.('general-chat', 9), false);
    source.archiveSession('general-chat');
    assert.deepEqual(source.queuedMessages?.('general-chat'), []);
  });

  it('tool rows carry optional call identity on the wire (callId/name/argsJson)', () => {
    const row: import('./data.ts').ChatMessage = {
      kind: 'tool', id: 't1', verb: 'Ran', target: 'cargo test', stat: 'done',
      callId: 'srv-1', name: 'run_command', argsJson: '{"program":"cargo","args":["test"]}',
    };
    const wire = JSON.parse(JSON.stringify(row)) as typeof row;
    assert.deepEqual(wire, row);
    assert.equal(row.kind === 'tool' ? row.callId : undefined, 'srv-1');
  });
});
