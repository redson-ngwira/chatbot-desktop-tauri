import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseStat } from './diffStat.ts';

// The stat string is owned by the data contract; parseStat must pass
// its numbers through verbatim (green +N / red -N rendering only).
describe('parseStat pass-through', () => {
  it('parses an additions-only stat', () => {
    assert.deepEqual(parseStat('+88'), { add: '+88', del: null, raw: '+88' });
  });
  it('parses additions and deletions', () => {
    assert.deepEqual(parseStat('+12 -3'), { add: '+12', del: '-3', raw: '+12 -3' });
    assert.deepEqual(parseStat('-4'), { add: null, del: '-4', raw: '-4' });
  });
  it('returns null for missing/blank stats', () => {
    assert.equal(parseStat(undefined), null);
    assert.equal(parseStat(null), null);
    assert.equal(parseStat(''), null);
    assert.equal(parseStat('   '), null);
  });
  it('keeps the raw string untouched for non-numeric stats', () => {
    const parsed = parseStat('explored');
    assert.equal(parsed?.raw, 'explored');
    assert.equal(parsed?.add, null);
    assert.equal(parsed?.del, null);
  });
});
