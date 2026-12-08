import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import { lastAssistantIndex } from './messageListModel.ts';

const user = (id: string): ChatMessage => ({ kind: 'user', id, text: id });
const assistant = (id: string): ChatMessage => ({ kind: 'assistant', id, text: id });
const tool = (id: string): ChatMessage => ({ kind: 'tool', id, verb: 'Edited', target: 'x.py' });

describe('lastAssistantIndex (feedback timestamp placement)', () => {
  it('points at the only assistant reply', () => {
    assert.equal(lastAssistantIndex([user('u1'), assistant('a1')]), 1);
  });

  it('ignores earlier assistant groups once a later reply exists', () => {
    assert.equal(
      lastAssistantIndex([user('u1'), assistant('a1'), user('u2'), assistant('a2'), tool('t1')]),
      3,
    );
  });

  it('returns -1 for empty and assistant-free threads', () => {
    assert.equal(lastAssistantIndex([]), -1);
    assert.equal(lastAssistantIndex([user('u1'), tool('t1')]), -1);
  });
});
