// Resolver tables (M7-2/M7-3a/M7-6/M7-9): saved x tools x configured x
// profile; heal-with-notice; unknown tools excluded from defaults.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingCatalog, CodingModel } from '../../bridge/shapes/catalog.ts';
import { describeModelAvailability, isToolCapable, resolveCodingModel, toolsLabel } from './resolveModel.ts';

function model(id: string, over: Partial<CodingModel> = {}): CodingModel {
  return { id, tools: true, ...over };
}
function catalog(models: CodingModel[], defaultModelId?: string): CodingCatalog {
  return defaultModelId === undefined ? { models } : { models, defaultModelId };
}

describe('resolveCodingModel precedence (M7-6)', () => {
  it('saved tool-capable model wins', () => {
    const cat = catalog([model('a'), model('b')]);
    const r = resolveCodingModel(cat, 'b', {});
    assert.equal(r.effectiveId, 'b');
    assert.equal(r.source, 'saved');
    assert.equal(r.savedUnavailable, false);
    assert.equal(r.notice, undefined);
  });

  it('no saved id: account default (catalog defaultModelId) wins when capable', () => {
    const cat = catalog([model('a'), model('b', { tools: false })], 'a');
    const r = resolveCodingModel(cat, null, {});
    assert.equal(r.effectiveId, 'a');
    assert.equal(r.source, 'accountDefault');
  });

  it('account default not tool-capable: locally-selected wins', () => {
    const cat = catalog([model('a'), model('b'), model('c', { tools: false })], 'c');
    const r = resolveCodingModel(cat, undefined, { locallySelectedId: 'b' });
    assert.equal(r.effectiveId, 'b');
    assert.equal(r.source, 'locallySelected');
  });

  it('falls back to first tool-capable in server order (never re-sorted)', () => {
    const cat = catalog([model('z-last-alpha', { tools: false }), model('m-mid'), model('a-first-alpha')]);
    const r = resolveCodingModel(cat, null, {});
    assert.equal(r.effectiveId, 'm-mid'); // server order, not alphabetical
    assert.equal(r.source, 'firstToolCapable');
  });

  it('explicit accountDefaultId opt overrides catalog defaultModelId', () => {
    const cat = catalog([model('a'), model('b')], 'a');
    const r = resolveCodingModel(cat, null, { accountDefaultId: 'b' });
    assert.equal(r.effectiveId, 'b');
    assert.equal(r.source, 'accountDefault');
  });

  it('no capable model: effectiveId null, source none', () => {
    const cat = catalog([model('a', { tools: false }), model('b', { tools: undefined })]);
    const r = resolveCodingModel(cat, null, { locallySelectedId: 'b' });
    assert.equal(r.effectiveId, null);
    assert.equal(r.source, 'none');
  });

  it('empty/undefined catalog: none, saved flagged unavailable', () => {
    const r = resolveCodingModel(undefined, 'saved-1', {});
    assert.equal(r.effectiveId, null);
    assert.equal(r.savedUnavailable, true);
    assert.equal(resolveCodingModel(null, null, {}).savedUnavailable, false);
  });
});

describe('heal-with-notice: the one unavailable decision (M7-2)', () => {
  it('saved id missing from catalog heals to account default with notice', () => {
    const cat = catalog([model('a'), model('b')], 'b');
    const r = resolveCodingModel(cat, 'gone', {});
    assert.equal(r.effectiveId, 'b');
    assert.equal(r.source, 'accountDefault');
    assert.equal(r.savedUnavailable, true);
    assert.ok(r.notice?.includes('"gone"'));
    assert.ok(r.reason.includes('not in catalog'));
  });

  it('saved model with tools=false heals', () => {
    const cat = catalog([model('a'), model('b', { tools: false })]);
    const r = resolveCodingModel(cat, 'b', {});
    assert.equal(r.effectiveId, 'a');
    assert.equal(r.savedUnavailable, true);
    assert.ok(r.reason.includes('not tool-capable'));
  });

  it('saved model with unavailableReason heals', () => {
    const cat = catalog([model('a'), model('b', { unavailableReason: 'retired' })]);
    const r = resolveCodingModel(cat, 'b', {});
    assert.equal(r.effectiveId, 'a');
    assert.ok(r.reason.includes('marked unavailable'));
  });

  it('unknown-tools saved model heals (excluded from defaults, M7-3a)', () => {
    const cat = catalog([model('a'), model('b', { tools: undefined })]);
    const r = resolveCodingModel(cat, 'b', {});
    assert.equal(r.effectiveId, 'a');
    assert.ok(r.reason.includes('tools unknown'));
  });

  it('heal with no capable fallback: null + notice', () => {
    const cat = catalog([model('b', { tools: false })]);
    const r = resolveCodingModel(cat, 'b', {});
    assert.equal(r.effectiveId, null);
    assert.equal(r.source, 'none');
    assert.equal(r.savedUnavailable, true);
    assert.ok(r.notice !== undefined);
  });
});

describe('tri-state honesty (M7-3a)', () => {
  it('labels: supported / unsupported / (tools unknown)', () => {
    assert.equal(toolsLabel(model('a', { tools: true })), 'tools');
    assert.equal(toolsLabel(model('a', { tools: false })), 'no tools');
    assert.equal(toolsLabel(model('a', { tools: undefined })), '(tools unknown)');
  });

  it('isToolCapable requires explicit true and no unavailableReason', () => {
    assert.equal(isToolCapable(model('a')), true);
    assert.equal(isToolCapable(model('a', { tools: undefined })), false);
    assert.equal(isToolCapable(model('a', { tools: false })), false);
    assert.equal(isToolCapable(model('a', { unavailableReason: 'x' })), false);
    assert.equal(isToolCapable(undefined), false);
  });

  it('unknown-tools model is never chosen as first fallback', () => {
    const cat = catalog([model('u', { tools: undefined }), model('ok')]);
    const r = resolveCodingModel(cat, null, {});
    assert.equal(r.effectiveId, 'ok');
  });

  it('describeModelAvailability surfaces label + reason for the picker', () => {
    assert.deepEqual(describeModelAvailability(model('a', { unavailableReason: 'down' })), {
      toolsLabel: 'tools', unavailableReason: 'down',
    });
    assert.deepEqual(describeModelAvailability(model('a', { tools: undefined })), {
      toolsLabel: '(tools unknown)',
    });
  });

  it('profile argument does not change precedence (account-only under B)', () => {
    const cat = catalog([model('a'), model('b')], 'a');
    for (const profile of ['account', 'something-else']) {
      const r = resolveCodingModel(cat, 'b', { profile });
      assert.equal(r.effectiveId, 'b');
      assert.equal(r.source, 'saved');
    }
  });
});
