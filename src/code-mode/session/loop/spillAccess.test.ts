// C6-8 spill consumption (session half): prune-marker locator
// binding, whole-content read via the B-U4 port seam, re-spill
// exemption, ledger deltas. No live host — the read fn is injected.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
import {
  exemptFromRespill,
  readSpillContent,
  readSpillForText,
  spillBindingsInText,
  spillLedgerDelta,
  spillLocatorInText,
  spillLocatorsInText,
} from './spillAccess.ts';

const CLIPPED =
  'head\n[truncated: 12345 bytes omitted; source spill:scope1:abc123]\ntail';

describe('locator resolution from prune markers', () => {
  it('binds the marker locator + omitted count', () => {
    assert.equal(spillLocatorInText(CLIPPED), 'spill:scope1:abc123');
    assert.deepEqual(spillBindingsInText(CLIPPED), [
      { locator: 'spill:scope1:abc123', omittedBytes: 12345 },
    ]);
    assert.equal(spillLocatorInText('no marker here'), null);
  });

  it('collects distinct locators in first-seen order', () => {
    const text =
      '[truncated: 5 bytes omitted; source a] x [truncated: 9 bytes omitted; source b] ' +
      '[truncated: 5 bytes omitted; source a]';
    assert.deepEqual(spillLocatorsInText(text), ['a', 'b']);
  });
});

describe('read-back via injected port', () => {
  it('returns the conversation-visible view whole', async () => {
    const seen: string[] = [];
    const view = await readSpillContent('loc-1', async (locator) => {
      seen.push(locator);
      return { locator, text: 'whole original output', bytes: 21 };
    });
    assert.deepEqual(seen, ['loc-1']);
    assert.equal(view.text, 'whole original output');
    assert.equal(view.bytes, 21);
    assert.equal(view.textBytes, 21);
    match(view.label, /Stored tool result/);
  });

  it('resolves the first marker in clipped text; null without one', async () => {
    const fake = async (locator: string) =>
      ({ locator, text: 'restored', bytes: 8 }) as const;
    const view = await readSpillForText(CLIPPED, fake);
    assert.equal(view?.locator, 'spill:scope1:abc123');
    assert.equal(await readSpillForText('plain text', fake), null);
  });
});

describe('re-spill exemption + ledger (C6-8 economics)', () => {
  it('spill reads are exempt; fresh oversize is not', () => {
    assert.equal(exemptFromRespill('anything', { fromSpillRead: true }), true);
    assert.equal(exemptFromRespill(CLIPPED, { locator: 'spill:scope1:abc123' }), true);
    assert.equal(exemptFromRespill('fresh large output'), false);
    assert.equal(exemptFromRespill(CLIPPED, { locator: 'other' }), false);
  });

  it('counts spilled bytes in the ledger bucket, never negative', () => {
    assert.deepEqual(spillLedgerDelta(4096), { wireBytesIn: 0, buckets: { spillBytes: 4096 } });
    assert.deepEqual(spillLedgerDelta(0), { wireBytesIn: 0, buckets: {} });
    assert.deepEqual(spillLedgerDelta(-5), { wireBytesIn: 0, buckets: {} });
  });
});
