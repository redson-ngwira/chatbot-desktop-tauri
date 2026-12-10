import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FEEDBACK_STORAGE_KEY,
  applyVote,
  castVote,
  loadVote,
  parseVoteMap,
  readVoteMap,
  voteKey,
  writeVoteMap,
  type VoteStorage,
} from './feedbackStore.ts';

function memoryStorage(seed: Record<string, string> = {}): VoteStorage {
  const data = new Map(Object.entries(seed));
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, v); },
  };
}

describe('feedbackStore', () => {
  it('keys votes by session and message, keeping same message ids apart', () => {
    let map = applyVote({}, 's1', 'm1', 'up');
    map = applyVote(map, 's2', 'm1', 'down');
    assert.equal(map[voteKey('s1', 'm1')], 'up');
    assert.equal(map[voteKey('s2', 'm1')], 'down');
    assert.equal(Object.keys(map).length, 2);
  });

  it('toggles the active vote off, and replaces with the other vote', () => {
    const storage = memoryStorage();
    castVote(storage, 's1', 'm1', 'up');
    assert.equal(loadVote(storage, 's1', 'm1'), 'up');
    castVote(storage, 's1', 'm1', 'up');
    assert.equal(loadVote(storage, 's1', 'm1'), null);
    castVote(storage, 's1', 'm1', 'down');
    assert.equal(loadVote(storage, 's1', 'm1'), 'down');
  });

  it('round-trips through storage without touching other keys', () => {
    const storage = memoryStorage({ 'other.key': 'keep' });
    writeVoteMap(storage, applyVote({}, 's1', 'm1', 'down'));
    assert.deepEqual(readVoteMap(storage), { [voteKey('s1', 'm1')]: 'down' });
    assert.equal(storage.getItem('other.key'), 'keep');
    assert.ok(JSON.parse(storage.getItem(FEEDBACK_STORAGE_KEY) ?? '{}'));
  });

  it('treats corrupt payloads and absent storage as no votes', () => {
    assert.deepEqual(parseVoteMap(null), {});
    assert.deepEqual(parseVoteMap('{not json'), {});
    assert.deepEqual(parseVoteMap('["up"]'), {});
    assert.deepEqual(parseVoteMap('{"a":"sideways","b":"up"}'), { b: 'up' });
    assert.deepEqual(readVoteMap(undefined), {});
    assert.equal(loadVote(undefined, 's1', 'm1'), null);
    assert.doesNotThrow(() => writeVoteMap(undefined, { a: 'up' }));
  });

  it('survives a storage that throws on read/write', () => {
    const throwing: VoteStorage = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('quota'); },
    };
    assert.deepEqual(readVoteMap(throwing), {});
    assert.doesNotThrow(() => writeVoteMap(throwing, { a: 'up' }));
  });
});
