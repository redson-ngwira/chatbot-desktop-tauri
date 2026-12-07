import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CUSTOMIZE_FIXTURES, CUSTOMIZE_TABS, filterCustomizeItems, makeUntitledItem,
  nextUntitledName, pickCustomizeItem,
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
