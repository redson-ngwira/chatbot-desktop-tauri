import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CUSTOMIZE_FIXTURES, CUSTOMIZE_TABS, collapsedCount, customizeEmptyText,
  filterCustomizeItems, makeUntitledItem, nextUntitledName, pickCustomizeItem,
  sectionMatchesScope, sectionsFromContext,
} from './customizeData.ts';

const RULE_NAMES_IN_ORDER = [
  'accessibility', 'agents', 'code-review', 'coding-style', 'design-quality',
  'development-workflow', 'fastapi', 'git-workflow', 'hooks', 'patterns',
  'performance', 'production-readiness', 'README', 'security', 'testing',
];

describe('customize fixture seed (untitled-name oracle only)', () => {
  it('exposes the seven pill tabs in screenshot order', () => {
    assert.deepEqual(CUSTOMIZE_TABS, [
      'Plugins', 'MCPs', 'Skills', 'Subagents', 'Rules', 'Commands', 'Hooks',
    ]);
  });

  it('Rules fixture matches the 22_55_47 list exactly (User 15, in order)', () => {
    assert.deepEqual(CUSTOMIZE_FIXTURES.Rules.map((item) => item.name), RULE_NAMES_IN_ORDER);
    for (const item of CUSTOMIZE_FIXTURES.Rules) {
      assert.ok(item.description !== '');
      assert.ok(item.body !== '');
    }
  });

  it('Subagents fixture carries the gama properties from the screenshot detail pane', () => {
    const gama = CUSTOMIZE_FIXTURES.Subagents.find((item) => item.name === 'gama');
    assert.equal(gama?.description, 'Describe when Agent should delegate to this subagent.');
    assert.equal(gama?.body, 'You are a specialized subagent. Describe its role and how it should respond.');
  });

  it('every tab has at least one fixture row', () => {
    for (const tab of CUSTOMIZE_TABS) assert.ok(CUSTOMIZE_FIXTURES[tab].length >= 1, tab);
  });
});

describe('filterCustomizeItems / pickCustomizeItem', () => {
  const rules = CUSTOMIZE_FIXTURES.Rules;

  it('filters by name case-insensitively and trims the query', () => {
    assert.deepEqual(filterCustomizeItems(rules, '  GIT ').map((i) => i.name), ['git-workflow']);
    assert.equal(filterCustomizeItems(rules, '').length, 15);
    assert.deepEqual(filterCustomizeItems(rules, 'zzz'), []);
  });

  it('picks the selected item, else the first visible, else null', () => {
    assert.equal(pickCustomizeItem(rules, 'testing')?.name, 'testing');
    assert.equal(pickCustomizeItem(rules, 'filtered-out')?.name, 'accessibility');
    assert.equal(pickCustomizeItem(rules, null)?.name, 'accessibility');
    assert.equal(pickCustomizeItem([], 'testing'), null);
  });
});

describe('New button derivations', () => {
  it('nextUntitledName walks untitled, untitled-2, ...', () => {
    assert.equal(nextUntitledName([]), 'untitled');
    assert.equal(nextUntitledName([makeUntitledItem('untitled')]), 'untitled-2');
    assert.equal(
      nextUntitledName([makeUntitledItem('untitled'), makeUntitledItem('untitled-2')]),
      'untitled-3',
    );
    assert.equal(nextUntitledName(CUSTOMIZE_FIXTURES.Rules), 'untitled');
  });
});

describe('sectionsFromContext (real project context)', () => {
  const context = {
    skills: [
      { name: 'demo-skill', description: 'Demo skill', path: '/p/.skills/demo' },
      { name: 'other-skill', description: 'Other', path: '/p/.skills/other' },
    ],
    sources: [
      { path: '/p/AGENTS.md', text: '[Project instructions from /p/AGENTS.md]' },
      { path: '/AGENTS.md', text: '[Project instructions from /AGENTS.md]' },
    ],
  };

  it('Skills totals are computed from the fetched array', () => {
    const sections = sectionsFromContext('Skills', context);
    assert.deepEqual(sections.map((s) => [s.title, s.total]), [['User', 2]]);
    assert.equal(sections[0].items[0].name, 'demo-skill');
    assert.equal(sections[0].items[0].path, '/p/.skills/demo');
    assert.equal(sections[0].showNew, false);
  });

  it('Rules come from instruction sources with real paths', () => {
    const sections = sectionsFromContext('Rules', context);
    assert.deepEqual(sections.map((s) => [s.title, s.total]), [['User', 2]]);
    assert.deepEqual(sections[0].items.map((i) => i.name), ['AGENTS.md', 'AGENTS.md']);
    assert.equal(sections[0].items[0].path, '/p/AGENTS.md');
  });

  it('no invented sections for Plugins/Subagents/Commands/Hooks', () => {
    for (const tab of ['Plugins', 'Subagents', 'Commands', 'Hooks', 'MCPs'] as const) {
      assert.deepEqual(sectionsFromContext(tab, context), [], tab);
    }
  });

  it('empty context yields computed zero totals, never fixture counts', () => {
    const empty = { skills: [], sources: [] };
    assert.equal(sectionsFromContext('Skills', empty)[0].total, 0);
    assert.deepEqual(sectionsFromContext('Skills', empty)[0].items, []);
    assert.equal(sectionsFromContext('Rules', empty)[0].total, 0);
  });

  it('scope filter keeps All and User only (real discoveries are local)', () => {
    const skills = sectionsFromContext('Skills', context);
    assert.equal(skills.filter((s) => sectionMatchesScope(s, 'All')).length, 1);
    assert.equal(skills.filter((s) => sectionMatchesScope(s, 'User')).length, 1);
    assert.equal(skills.filter((s) => sectionMatchesScope(s, 'Plugins')).length, 0);
  });

  it('collapsedCount derives from the computed total', () => {
    const skills = sectionsFromContext('Skills', context);
    assert.equal(collapsedCount(skills[0], skills[0].items.length), 0);
    assert.equal(collapsedCount(skills[0], 1), 1);
  });

  it('empty-state copy names the real discovery source', () => {
    assert.ok(customizeEmptyText('Skills').includes('No skills'));
    assert.ok(customizeEmptyText('MCPs').includes('.cursor/mcp.json'));
    assert.ok(customizeEmptyText('Rules').includes('instruction sources'));
  });
});
