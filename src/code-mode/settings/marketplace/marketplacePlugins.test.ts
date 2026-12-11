// Marketplace entry/installed mapping onto catalogue rows.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  installedPluginRow, marketplaceEntryPlugin, marketplaceSectionsFromMarkets,
} from './marketplaceData.ts';

describe('marketplace plugin mappings', () => {
  it('maps an entry to an installable row and marks installed ones', () => {
    const market = { name: 'team-one', path: '/home/u/.redchats/plugins/marketplaces/team-one' };
    const entry = { name: 'demo', description: 'Demo plugin', version: '0.1.0' };
    const fresh = marketplaceEntryPlugin(market, entry, new Set());
    assert.equal(fresh.installed, false);
    assert.equal(fresh.installMarketplacePath, market.path);
    assert.equal(fresh.installName, 'demo');
    const done = marketplaceEntryPlugin(market, entry, new Set(['demo']));
    assert.equal(done.installed, true);
  });

  it('groups entries into one section per marketplace', () => {
    const sections = marketplaceSectionsFromMarkets([
      { name: 'a-market', path: '/a', plugins: [{ name: 'one', description: '', version: '' }] },
      { name: 'b-market', path: '/b', plugins: [] },
    ], new Set());
    assert.deepEqual(sections.map((s) => [s.id, s.title, s.total]), [
      ['marketplace:a-market', 'a-market', 1],
      ['marketplace:b-market', 'b-market', 0],
    ]);
  });

  it('maps an installed plugin with its component contents', () => {
    const row = installedPluginRow({
      name: 'code-review', displayName: 'Code Review', description: 'Reviews PRs',
      publisher: 'Anthropic', version: '1.0.1', path: '/p/code-review',
      components: { skills: ['review'], agents: [], commands: ['review-pr'], rules: [], hooks: false, mcp: true },
    });
    assert.equal(row.name, 'Code Review');
    assert.equal(row.installed, true);
    assert.deepEqual(row.detail?.skills, [{ name: 'review', description: '' }]);
    assert.deepEqual(row.detail?.mcps, ['code-review']);
  });
});
