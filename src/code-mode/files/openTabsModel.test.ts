// Preview-tab semantics (F-03) and dirty guards (F-06/F-08).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activateTab, closeTab, decideClose, markTabDirty, openTab, promoteTab,
  type TabsState,
} from './openTabsModel.ts';

const empty: TabsState = { tabs: [], activePath: null };

describe('preview semantics (F-03)', () => {
  it('cycles a single preview through three single-click opens', () => {
    let s = openTab(empty, 'a.ts');
    s = openTab(s, 'b.ts');
    s = openTab(s, 'c.ts');
    assert.deepEqual(s.tabs.map((t) => t.path), ['c.ts']);
    assert.equal(s.tabs[0]?.preview, true);
    assert.equal(s.activePath, 'c.ts');
  });

  it('double-click (permanent open) pins the tab and stops cycling', () => {
    let s = openTab(empty, 'a.ts');
    s = openTab(s, 'a.ts', { preview: false });
    assert.equal(s.tabs[0]?.preview, false);
    s = openTab(s, 'b.ts');
    assert.deepEqual(s.tabs.map((t) => t.path), ['a.ts', 'b.ts']);
  });

  it('promoteTab pins a preview in place', () => {
    let s = openTab(empty, 'a.ts');
    s = promoteTab(s, 'a.ts');
    assert.equal(s.tabs[0]?.preview, false);
  });

  it('editing a preview promotes it to permanent', () => {
    let s = openTab(empty, 'a.ts');
    s = markTabDirty(s, 'a.ts', true);
    assert.deepEqual(s.tabs[0], { path: 'a.ts', preview: false, dirty: true });
    s = openTab(s, 'b.ts');
    assert.deepEqual(s.tabs.map((t) => t.path), ['a.ts', 'b.ts']);
  });

  it('a dirty tab is never auto-replaced', () => {
    let s = openTab(empty, 'a.ts');
    s = markTabDirty(s, 'a.ts', true);
    const after = openTab(s, 'b.ts');
    assert.equal(after.tabs[0]?.path, 'a.ts');
    assert.equal(after.tabs[0]?.preview, false);
    assert.equal(after.tabs[1]?.path, 'b.ts');
  });
});

describe('close guards (F-06)', () => {
  it('refuses to close a dirty tab until forced', () => {
    let s = openTab(empty, 'a.ts', { preview: false });
    s = markTabDirty(s, 'a.ts', true);
    assert.deepEqual(decideClose(s, 'a.ts'), { allowed: false, reason: 'dirty' });
    const forced = closeTab(markTabDirty(s, 'a.ts', false), 'a.ts');
    assert.deepEqual(forced.tabs, []);
    assert.equal(forced.activePath, null);
  });

  it('moves activation to the next, else previous tab', () => {
    let s = openTab(empty, 'a.ts', { preview: false });
    s = openTab(s, 'b.ts', { preview: false });
    s = openTab(s, 'c.ts', { preview: false });
    s = activateTab(s, 'b.ts');
    assert.equal(closeTab(s, 'b.ts').activePath, 'c.ts');
    assert.equal(closeTab(closeTab(s, 'c.ts'), 'b.ts').activePath, 'a.ts');
  });
});
