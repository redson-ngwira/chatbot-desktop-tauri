import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CUSTOMIZE_FIXTURES, CUSTOMIZE_TABS, collapsedCount, filterCustomizeItems,
  makeUntitledItem, nextUntitledName, pickCustomizeItem, sectionMatchesScope,
  sectionsForTab,
} from './customizeData.ts';

const RULE_NAMES_IN_ORDER = [
  'accessibility', 'agents', 'code-review', 'coding-style', 'design-quality',
  'development-workflow', 'fastapi', 'git-workflow', 'hooks', 'patterns',
  'performance', 'production-readiness', 'README', 'security', 'testing',
];

describe('customize fixtures', () => {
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

describe('sectioned customize lists (00_07_29+ screenshots)', () => {
  it('Skills sections carry the screenshot totals and samples', () => {
    const sections = sectionsForTab('Skills');
    assert.deepEqual(sections.map((s) => [s.title, s.total]), [['User', 78], ['Plugins', 303]]);
    assert.equal(sections[0].items[0].name, 'ask-matt');
    assert.equal(sections[1].items[0].name, 'access');
    assert.equal(sections[0].showNew, true);
    assert.equal(sections[1].showNew, false);
  });

  it('Commands has an empty User section and 4 plugin commands', () => {
    const sections = sectionsForTab('Commands');
    assert.deepEqual(sections.map((s) => [s.title, s.total]), [['User', 0], ['Plugins', 4]]);
    assert.equal(sections[1].items[1].name, 'code-review');
  });

  it('Hooks groups keep source titles and totals', () => {
    const sections = sectionsForTab('Hooks');
    assert.deepEqual(
      sections.map((s) => [s.title, s.total]),
      [['Claude User', 2], ['superpowers', 1], ['ralph-loop', 1], ['ecc', 21]],
    );
  });

  it('scope filter keeps All, User (incl. Claude User), and Plugins', () => {
    const hooks = sectionsForTab('Hooks');
    assert.equal(hooks.filter((s) => sectionMatchesScope(s, 'All')).length, 4);
    assert.deepEqual(
      hooks.filter((s) => sectionMatchesScope(s, 'User')).map((s) => s.title),
      ['Claude User'],
    );
    assert.equal(sectionsForTab('Skills').filter((s) => sectionMatchesScope(s, 'Plugins')).length, 1);
  });

  it('collapsedCount derives the Show-more tail from the fixture total', () => {
    const skills = sectionsForTab('Skills');
    assert.equal(collapsedCount(skills[0], skills[0].items.length), 73);
    assert.equal(collapsedCount(skills[1], 5), 298);
  });
});
