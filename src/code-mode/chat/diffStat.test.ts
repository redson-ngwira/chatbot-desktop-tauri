import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseStat, sumFileStats } from './diffStat.ts';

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

// Files Changed turn totals: sums only ever come from parseable
// per-file stats; any absent/non-numeric stat marks the totals
// incomplete so the card degrades instead of showing a partial sum
// as if it were the turn total.
describe('sumFileStats', () => {
  it('sums additions-only stats', () => {
    assert.deepEqual(sumFileStats([{ stat: '+88' }]), { add: 88, del: 0, complete: true });
  });
  it('sums mixed add/del stats across files', () => {
    assert.deepEqual(
      sumFileStats([{ stat: '+6 -5' }, { stat: '+10' }, { stat: '-2' }]),
      { add: 16, del: 7, complete: true },
    );
  });
  it('marks totals incomplete when a stat is unparseable', () => {
    assert.deepEqual(
      sumFileStats([{ stat: '+6' }, { stat: 'explored' }]),
      { add: 6, del: 0, complete: false },
    );
  });
  it('marks totals incomplete when a stat is absent', () => {
    assert.deepEqual(
      sumFileStats([{ stat: '+6' }, {}]),
      { add: 6, del: 0, complete: false },
    );
  });
  it('returns null when nothing parses', () => {
    assert.equal(sumFileStats([]), null);
    assert.equal(sumFileStats([{ stat: 'explored' }, {}]), null);
  });
});
