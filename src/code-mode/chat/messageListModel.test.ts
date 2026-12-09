import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import { lastAssistantIndex, lastToolIndex, splitThoughtLabel } from './messageListModel.ts';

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

describe('lastToolIndex (latest-row running derivation)', () => {
  it('points at the most recent tool row', () => {
    assert.equal(lastToolIndex([user('u1'), tool('t1'), assistant('a1'), tool('t2')]), 3);
    assert.equal(lastToolIndex([tool('t1'), user('u1')]), 0);
  });
  it('returns -1 for empty and tool-free threads', () => {
    assert.equal(lastToolIndex([]), -1);
    assert.equal(lastToolIndex([user('u1'), assistant('a1')]), -1);
  });
});

describe('splitThoughtLabel (two-tone meta line)', () => {
  it('splits verb from duration/qualifier', () => {
    assert.deepEqual(splitThoughtLabel('Thought 2s'), { verb: 'Thought', rest: '2s' });
    assert.deepEqual(splitThoughtLabel('Thought briefly'), { verb: 'Thought', rest: 'briefly' });
  });
  it('keeps single-word and blank labels whole', () => {
    assert.deepEqual(splitThoughtLabel('Thought'), { verb: 'Thought', rest: '' });
    assert.deepEqual(splitThoughtLabel(''), { verb: '', rest: '' });
    assert.deepEqual(splitThoughtLabel('  Thought   1m 9s '), { verb: 'Thought', rest: '1m 9s' });
  });
});
