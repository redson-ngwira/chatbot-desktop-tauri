import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  filterPlugins, MARKETPLACE_PAGE_SIZE, marketplaceSectionsFromContext,
  remainingCount, visiblePlugins,
} from './marketplaceData.ts';

const context = {
  skills: [
    { name: 'demo-skill', description: 'Demo skill', path: '/p/.skills/demo' },
    { name: 'alpha', description: 'Alpha skill', path: '/p/.skills/alpha' },
    { name: 'beta', description: 'Beta skill', path: '/p/.skills/beta' },
    { name: 'gamma', description: 'Gamma skill', path: '/p/.skills/gamma' },
    { name: 'delta', description: 'Delta skill', path: '/p/.skills/delta' },
  ],
  mcpServers: [{ name: 'figma' }, { name: 'chrome-devtools' }],
};

describe('marketplaceSectionsFromContext (real project context)', () => {
  it('lists discovered skills and MCP servers as Local entries with computed totals', () => {
    const sections = marketplaceSectionsFromContext(context);
    assert.deepEqual(
      sections.map((s) => [s.title, s.total]),
      [['Skills', 5], ['MCP Servers', 2]],
    );
    const skill = sections[0].plugins[0];
    assert.equal(skill.id, 'skill:demo-skill');
    assert.equal(skill.publisher, 'Local');
    assert.equal(skill.path, '/p/.skills/demo');
    assert.equal(skill.verified, undefined);
    const mcp = sections[1].plugins[0];
    assert.equal(mcp.id, 'mcp:figma');
    assert.equal(mcp.publisher, 'Local');
    assert.ok(mcp.description.includes('.cursor/mcp.json'));
    assert.deepEqual(mcp.detail?.mcps, ['figma']);
  });

  it('empty context yields honest zero-total sections, never fixture entries', () => {
    const sections = marketplaceSectionsFromContext({ skills: [], mcpServers: [] });
    assert.deepEqual(
      sections.map((s) => [s.title, s.total, s.plugins.length]),
      [['Skills', 0, 0], ['MCP Servers', 0, 0]],
    );
  });
});

describe('filterPlugins / visiblePlugins / remainingCount', () => {
  const skills = marketplaceSectionsFromContext(context)[0];

  it('filters by name, description, and path case-insensitively', () => {
    assert.deepEqual(filterPlugins(skills.plugins, 'DEMO').map((p) => p.id), ['skill:demo-skill']);
    assert.deepEqual(filterPlugins(skills.plugins, '.skills/alpha').map((p) => p.id), ['skill:alpha']);
    assert.equal(filterPlugins(skills.plugins, '').length, skills.plugins.length);
  });

  it('shows four rows collapsed and the full discovered list when expanded', () => {
    assert.equal(visiblePlugins(skills, '', false).length, MARKETPLACE_PAGE_SIZE);
    assert.equal(visiblePlugins(skills, '', true).length, 5);
    assert.equal(remainingCount(skills, '', false), 1);
    assert.equal(remainingCount(skills, '', true), 0);
    assert.equal(remainingCount(skills, 'demo', false), 0);
  });
});
