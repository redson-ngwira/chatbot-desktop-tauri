// Token formatting for the context ring/tray.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatTokens } from './contextUsageFormat.ts';

describe('formatTokens', () => {
  it('formats small counts verbatim and thousands compactly', () => {
    assert.equal(formatTokens(0), '0');
    assert.equal(formatTokens(542), '542');
    assert.equal(formatTokens(999), '999');
    assert.equal(formatTokens(1000), '1K');
    assert.equal(formatTokens(4600), '4.6K');
    assert.equal(formatTokens(165900), '165.9K');
    assert.equal(formatTokens(256000), '256K');
  });
});
