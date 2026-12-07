import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DISCOVER_PLUGINS, MARKETPLACE_SECTIONS, filterPlugins, remainingCount,
  visiblePlugins,
} from './marketplaceData.ts';

describe('marketplace fixtures', () => {
  it('carries the screenshot sections with their totals', () => {
    assert.deepEqual(
      MARKETPLACE_SECTIONS.map((s) => [s.title, s.total]),
      [
        ['Featured', 9], ['Ecc', 1], ['Developer Tools', 38],
        ['Infrastructure', 30], ['Security', 29], ['Agent Skills & Memory', 21],
        ['DevOps', 20], ['Databases', 17],
      ],
    );
  });

  it('Discover is the first three Featured plugins', () => {
    assert.deepEqual(
      DISCOVER_PLUGINS.map((p) => p.name),
      MARKETPLACE_SECTIONS[0].plugins.slice(0, 3).map((p) => p.name),
    );
  });

  it('Figma detail advertises 1 MCP and 18 skills', () => {
    const figma = MARKETPLACE_SECTIONS[0].plugins.find((p) => p.id === 'figma');
    assert.deepEqual(figma?.detail?.mcps, ['Figma']);
    assert.equal(figma?.detail?.skillsTotal, 18);
  });
});

describe('filterPlugins / visiblePlugins / remainingCount', () => {
  const featured = MARKETPLACE_SECTIONS[0];

  it('filters by name and description case-insensitively', () => {
    assert.deepEqual(filterPlugins(featured.plugins, 'FIGMA').map((p) => p.id), ['figma']);
    assert.deepEqual(filterPlugins(featured.plugins, 'logs').map((p) => p.id), ['datadog']);
    assert.equal(filterPlugins(featured.plugins, '').length, featured.plugins.length);
  });

  it('shows four rows collapsed and the sample when expanded', () => {
    assert.equal(visiblePlugins(featured, '', false).length, 4);
    assert.equal(visiblePlugins(featured, '', true).length, featured.plugins.length);
    assert.equal(remainingCount(featured, '', false), 5);
    assert.equal(remainingCount(featured, '', true), 0);
    assert.equal(remainingCount(featured, 'figma', false), 0);
  });
});
