import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canvasLinkTarget } from './artifactTarget.ts';

describe('canvasLinkTarget', () => {
  it('strips the canvas scheme and any trailing slash', () => {
    assert.equal(canvasLinkTarget('canvas://storefront'), 'storefront');
    assert.equal(canvasLinkTarget('canvas://reports/weekly/'), 'reports/weekly');
    assert.equal(canvasLinkTarget('canvas:notes.canvas.tsx'), 'notes.canvas.tsx');
  });

  it('does not treat other link schemes as canvas targets', () => {
    assert.equal(canvasLinkTarget('https://example.com'), null);
    assert.equal(canvasLinkTarget('javascript:alert(1)'), null);
    assert.equal(canvasLinkTarget('canvas://'), null);
    assert.equal(canvasLinkTarget('  '), null);
  });
});
