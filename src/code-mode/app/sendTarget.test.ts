import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createMockDataSource } from './data.ts';
import { sendTargetSession, sendWithAutoCreate } from './sendTarget.ts';

describe('sendTargetSession: landing-composer auto-create', () => {
  it('returns the active session unchanged without creating one', () => {
    const source = createMockDataSource();
    const before = source.sessions().length;
    assert.equal(sendTargetSession(source, 'general-chat'), 'general-chat');
    assert.equal(source.sessions().length, before);
  });

  it('creates a session when none is active', () => {
    const source = createMockDataSource();
    const before = source.sessions().length;
    const id = sendTargetSession(source, null);
    assert.equal(source.sessions().length, before + 1);
    assert.ok(source.sessions().some((s) => s.id === id));
  });
});

describe('sendWithAutoCreate', () => {
  it('sends into the active session when one exists', () => {
    const source = createMockDataSource();
    const id = sendWithAutoCreate(source, 'general-chat', 'hello there');
    assert.equal(id, 'general-chat');
    const texts = source.messages('general-chat').filter((m) => m.kind === 'user');
    assert.ok(texts.some((m) => m.kind === 'user' && m.text === 'hello there'));
  });

  it('creates then sends when no session is active (message not dropped)', () => {
    const source = createMockDataSource();
    const before = source.sessions().length;
    const id = sendWithAutoCreate(source, null, 'first message');
    assert.equal(source.sessions().length, before + 1);
    const messages = source.messages(id);
    assert.equal(messages[0].kind, 'user');
    assert.deepEqual(messages[0], { kind: 'user', id: messages[0].id, text: 'first message' });
    // Reusing the created id must not create a second session.
    assert.equal(sendWithAutoCreate(source, id, 'second'), id);
    assert.equal(source.sessions().length, before + 1);
  });
});
