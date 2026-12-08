// Pure transitions for tabs, diff review decisions, and the fixture shell.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CHANGE_SCOPES, acceptAll, closeOtherTabs, closeTab, decisionFor, fileBaseName, fileStats,
  hunkStats, pendingHunks, rejectAll, resolvedLines, runTerminalCommand,
  selectionPillPlacement, selectionRefFromLines, selectionShortcuts, withDecision,
  withPathDecisions,
} from './paneModel.ts';
import type { Hunk, PaneTab, TermLine } from './paneModel.ts';

const HUNKS: Hunk[] = [
  {
    id: 'h1',
    header: '@@ -1,2 +1,3 @@',
    lines: [
      { kind: 'ctx', text: 'keep', oldNo: 1, newNo: 1 },
      { kind: 'del', text: 'old line', oldNo: 2 },
      { kind: 'add', text: 'new line', newNo: 2 },
      { kind: 'add', text: 'extra', newNo: 3 },
    ],
  },
  {
    id: 'h2',
    header: '@@ -9,1 +9,2 @@',
    lines: [
      { kind: 'del', text: 'gone', oldNo: 9 },
      { kind: 'add', text: 'here', newNo: 9 },
    ],
  },
];

const TABS: PaneTab[] = [
  { id: 'a', label: 'a.py', kind: 'editor' },
  { id: 'b', label: 'zsh', kind: 'terminal' },
  { id: 'c', label: 'Plan', kind: 'plan' },
];

describe('diff decisions', () => {
  it('defaults to pending and records a per-hunk decision', () => {
    const d = withDecision({}, 'h1', 'accepted');
    assert.equal(decisionFor(d, 'h1'), 'accepted');
    assert.equal(decisionFor(d, 'h2'), 'pending');
    assert.equal(pendingHunks(HUNKS, d).map((h) => h.id).join(','), 'h2');
  });

  it('accepted resolves to ctx+add (deletions dropped)', () => {
    const lines = resolvedLines(HUNKS[0], 'accepted');
    assert.deepEqual(lines.map((l) => l.text), ['keep', 'new line', 'extra']);
    assert.ok(lines.every((l) => l.kind === 'ctx'));
  });

  it('rejected restores the original (additions dropped)', () => {
    const lines = resolvedLines(HUNKS[0], 'rejected');
    assert.deepEqual(lines.map((l) => l.text), ['keep', 'old line']);
    assert.ok(lines.every((l) => l.kind === 'ctx'));
  });

  it('pending keeps the full diff untouched', () => {
    assert.equal(resolvedLines(HUNKS[0], 'pending').length, 4);
  });

  it('accept-all / reject-all mark every hunk', () => {
    assert.equal(pendingHunks(HUNKS, acceptAll(HUNKS, {})).length, 0);
    assert.equal(decisionFor(rejectAll(HUNKS, {}), 'h2'), 'rejected');
  });

  it('withPathDecisions marks only hunks of the named files', () => {
    const files = [
      { path: 'a.py', hunks: HUNKS },
      { path: 'b.py', hunks: [{ id: 'h9', header: '', lines: [] }] },
    ];
    const d = withPathDecisions({}, files, ['a.py'], 'accepted');
    assert.equal(decisionFor(d, 'h1'), 'accepted');
    assert.equal(decisionFor(d, 'h2'), 'accepted');
    assert.equal(decisionFor(d, 'h9'), 'pending');
    assert.equal(decisionFor(withPathDecisions(d, files, ['b.py'], 'rejected'), 'h2'), 'accepted');
  });

  it('stats count additions and deletions per hunk and file', () => {
    assert.deepEqual(hunkStats(HUNKS[0]), { added: 2, removed: 1 });
    assert.deepEqual(fileStats(HUNKS), { added: 3, removed: 2, pending: 2 });
  });
});

describe('tab state', () => {
  it('closing the active tab activates the next sibling', () => {
    const s = closeTab({ tabs: TABS, activeId: 'a' }, 'a');
    assert.equal(s.activeId, 'b');
    assert.equal(s.tabs.length, 2);
  });

  it('closing the last tab activates the previous one', () => {
    const s = closeTab({ tabs: TABS, activeId: 'c' }, 'c');
    assert.equal(s.activeId, 'b');
  });

  it('closing an inactive tab keeps the active tab', () => {
    const s = closeTab({ tabs: TABS, activeId: 'a' }, 'c');
    assert.equal(s.activeId, 'a');
  });

  it('closing the only tab leaves no active tab', () => {
    const s = closeTab({ tabs: [TABS[0]], activeId: 'a' }, 'a');
    assert.deepEqual(s, { tabs: [], activeId: null });
  });

  it('close-others keeps only the target and activates it', () => {
    const s = closeOtherTabs({ tabs: TABS, activeId: 'a' }, 'c');
    assert.deepEqual(s.tabs.map((t) => t.id), ['c']);
    assert.equal(s.activeId, 'c');
  });
});

describe('fixture terminal', () => {
  const start: TermLine[] = [];

  it('echo prints its argument after the prompt echo', () => {
    const lines = runTerminalCommand(start, 'echo hello world');
    assert.deepEqual(lines.map((l) => l.text), ['$ echo hello world', 'hello world']);
  });

  it('unknown commands get a canned "$ command" line', () => {
    const lines = runTerminalCommand(start, 'npm test');
    assert.equal(lines[1].text, '$ npm test');
  });

  it('empty input is a no-op and clear wipes the scrollback', () => {
    const lines = runTerminalCommand(start, 'pwd');
    assert.equal(runTerminalCommand(lines, '  ').length, lines.length);
    assert.equal(runTerminalCommand(lines, 'clear').length, 0);
  });
});

describe('selection references', () => {
  it('normalises line order and rejects empty selections', () => {
    assert.deepEqual(selectionRefFromLines('risk.py', [130, 127, 129]), {
      file: 'risk.py', startLine: 127, endLine: 130,
    });
    assert.equal(selectionRefFromLines('risk.py', []), null);
  });
});

describe('change scopes', () => {
  it('carries the five screenshot scope labels with the turn stat', () => {
    assert.deepEqual(
      CHANGE_SCOPES.map((s) => s.label),
      ['Last Agent Turn', 'Uncommitted', 'Staged', 'Unstaged', 'Commits'],
    );
    assert.equal(CHANGE_SCOPES[0].stat, '+1552');
  });
});

describe('selection pill placement + diff file names', () => {
  it('floats above the selection and clamps left inside the root', () => {
    assert.deepEqual(
      selectionPillPlacement({ left: 40, top: 300, bottom: 390 }, { width: 800, height: 600 }),
      { left: 40, top: 258 },
    );
    assert.deepEqual(
      selectionPillPlacement({ left: 790, top: 300, bottom: 390 }, { width: 800, height: 600 }),
      { left: 530, top: 258 },
    );
  });

  it('flips below the selection near the top of the pane', () => {
    assert.deepEqual(
      selectionPillPlacement({ left: 20, top: 30, bottom: 90 }, { width: 800, height: 600 }),
      { left: 20, top: 98 },
    );
  });

  it('takes the basename for diff selection references', () => {
    assert.equal(fileBaseName('config/default.yaml'), 'default.yaml');
    assert.equal(fileBaseName('risk.py'), 'risk.py');
    assert.equal(fileBaseName('src/strategies/__init__.py'), '__init__.py');
  });
});

describe('selectionShortcuts (platform labels)', () => {
  it('uses Ctrl labels off macOS', () => {
    assert.deepEqual(selectionShortcuts('Win32'), {
      addToChat: ['Ctrl', 'L'],
      addToSideChat: ['Ctrl', 'Shift', 'S'],
    });
  });

  it('uses symbol labels on macOS platforms', () => {
    assert.deepEqual(selectionShortcuts('MacIntel'), {
      addToChat: ['⌘', 'L'],
      addToSideChat: ['⌘', '⇧', 'S'],
    });
  });
});
