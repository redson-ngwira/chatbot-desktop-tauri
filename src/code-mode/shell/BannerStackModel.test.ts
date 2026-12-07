// BannerStack model oracles (E15/X-13): scope stacking order,
// id dedupe mirroring the store reducer, simultaneous-failure
// visibility, and the readiness/guard distinction.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Banner } from '../../runtime/events.ts';
import {
  BANNER_STACK_CSS, bannerScopeClass, bannerScopeLabel, bannerScopeRank,
  isGuardBanner, isReadinessBanner, orderBanners,
} from './BannerStackModel.ts';

const banner = (id: string, scope: string, message = `msg-${id}`): Banner => ({
  id, scope, message, dismissible: true,
});

describe('scope stacking order (E15)', () => {
  it('ranks readiness above global above pane-local', () => {
    assert.ok(bannerScopeRank('readiness') < bannerScopeRank('global'));
    assert.ok(bannerScopeRank('global') < bannerScopeRank('verification'));
    const ordered = orderBanners([
      banner('pane', 'verification'),
      banner('global', 'global'),
      banner('boot', 'readiness'),
      banner('task', 'task'),
    ]);
    assert.deepEqual(ordered.map((b) => b.id), ['boot', 'global', 'pane', 'task']);
  });

  it('keeps arrival order inside one scope rank (stable)', () => {
    const ordered = orderBanners([
      banner('b', 'verification'),
      banner('a', 'verification'),
      banner('c', 'readiness'),
      banner('d', 'readiness'),
    ]);
    assert.deepEqual(ordered.map((x) => x.id), ['c', 'd', 'b', 'a']);
  });
});

describe('dedupe (store replace-in-place semantics)', () => {
  it('a re-pushed id updates text in place, rendered once', () => {
    const ordered = orderBanners([
      banner('1', 'global', 'first'),
      banner('2', 'task', 'other'),
      banner('1', 'global', 'updated'),
    ]);
    assert.deepEqual(ordered.map((b) => b.id), ['1', '2']);
    assert.equal(ordered[0].message, 'updated');
  });

  it('two simultaneous failures with distinct ids both render', () => {
    const ordered = orderBanners([
      banner('1', 'verification', 'same text'),
      banner('2', 'verification', 'same text'),
    ]);
    assert.equal(ordered.length, 2);
  });

  it('empty input renders nothing', () => {
    assert.deepEqual(orderBanners([]), []);
  });
});

describe('readiness / guard banners', () => {
  it('readiness scope is identified and styled strongest', () => {
    assert.equal(isReadinessBanner(banner('1', 'readiness')), true);
    assert.equal(isReadinessBanner(banner('1', 'global')), false);
    assert.ok(BANNER_STACK_CSS.includes('.cm-banner--readiness'));
  });

  it('guard scopes are readiness and global only', () => {
    assert.equal(isGuardBanner(banner('1', 'readiness')), true);
    assert.equal(isGuardBanner(banner('1', 'global')), true);
    assert.equal(isGuardBanner(banner('1', 'task')), false);
  });
});

describe('scope label + class', () => {
  it('labels capitalize the raw scope; classes slugify it', () => {
    assert.equal(bannerScopeLabel('verification'), 'Verification');
    assert.equal(bannerScopeLabel('readiness'), 'Readiness');
    assert.equal(bannerScopeLabel(''), 'Notice');
    assert.equal(bannerScopeClass('verification/transport'), 'verification-transport');
    assert.equal(bannerScopeClass('Task 42'), 'task-42');
    assert.equal(bannerScopeClass('///'), 'plain');
  });
});
