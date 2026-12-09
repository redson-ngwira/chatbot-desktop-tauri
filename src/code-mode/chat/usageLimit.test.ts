import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import { isUsageLimitText, lastUserTextBefore, usageLimitBannerIndex } from './usageLimit.ts';

const user = (id: string, text = id): ChatMessage => ({ kind: 'user', id, text });
const assistant = (id: string, text = id): ChatMessage => ({ kind: 'assistant', id, text });
const tool = (id: string): ChatMessage => ({ kind: 'tool', id, verb: 'Ran', target: 'x' });

describe('isUsageLimitText', () => {
  it('matches the conservative markers', () => {
    assert.equal(isUsageLimitText('Usage limit reached'), true);
    assert.equal(isUsageLimitText('HTTP 429 Too Many Requests'), true);
    assert.equal(isUsageLimitText('quota exceeded for this minute'), true);
    assert.equal(isUsageLimitText('Send failed: 429'), true);
  });
  it('does not match near misses', () => {
    assert.equal(isUsageLimitText('usage-bar.d.ts'), false);
    assert.equal(isUsageLimitText('error 4290 rows'), false);
    assert.equal(isUsageLimitText('Agent turn failed'), false);
    assert.equal(isUsageLimitText(''), false);
  });
});

describe('usageLimitBannerIndex (trailing assistant error rows only)', () => {
  it('flags a quota cut-off as the final message', () => {
    const messages = [user('u1'), assistant('a1', '429 Too Many Requests')];
    assert.equal(usageLimitBannerIndex(messages), 1);
  });
  it('ignores a quota row the user already moved past', () => {
    const messages = [
      user('u1'),
      assistant('a1', 'usage limit reached'),
      user('u2', 'retry please'),
      assistant('a2', 'Back on it.'),
    ];
    assert.equal(usageLimitBannerIndex(messages), -1);
  });
  it('ignores quota text in user/tool rows and plain failures', () => {
    assert.equal(usageLimitBannerIndex([assistant('a1', 'quota'), user('u1')]), -1);
    assert.equal(usageLimitBannerIndex([user('u1', 'what is a quota?')]), -1);
    assert.equal(usageLimitBannerIndex([user('u1'), assistant('a1', 'Agent turn failed')]), -1);
    assert.equal(usageLimitBannerIndex([user('u1'), tool('t1')]), -1);
    assert.equal(usageLimitBannerIndex([]), -1);
  });
});

describe('lastUserTextBefore', () => {
  it('finds the nearest preceding user text', () => {
    const messages = [user('u1', 'first'), assistant('a1'), user('u2', 'second'), assistant('a2', '429')];
    assert.equal(lastUserTextBefore(messages, 3), 'second');
    assert.equal(lastUserTextBefore(messages, 1), 'first');
  });
  it('skips blank user rows and returns null when none precede', () => {
    const messages = [user('u1', '  '), assistant('a1', '429')];
    assert.equal(lastUserTextBefore(messages, 1), null);
    assert.equal(lastUserTextBefore([], 0), null);
  });
});
