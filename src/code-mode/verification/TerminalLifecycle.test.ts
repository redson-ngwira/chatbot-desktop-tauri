// Terminal lifecycle fixtures (V-01…V-05, V-16, V-19, V-21, V-23):
// cap 4, input suspension, idempotent close + forced naming,
// confirm-or-preserve scope decisions, selection sanitisation.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_TERMINAL_TABS, applyCloseOutcome, applyExit, applyScopeDecision,
  canAddTab, inputSuspended, mapHostPhase, phaseLabel, readyTab, requestClose,
  reservedTab, resizeGuard, sanitizeTerminalOutput, scopeNeedsConfirm,
  selectionToComposer, shellProfileLabel, spawningTab,
} from './TerminalLifecycle.ts';

const scope = { owner: 'acct-1', project: '/work/app' };
const nextScope = { owner: 'acct-1', project: '/work/other' };

function liveTab() {
  return readyTab(spawningTab(reservedTab(scope, 80, 24)), {
    sessionId: 'term-1-abcd', shellId: 'posix', shellPath: '/bin/zsh', cols: 80, rows: 24,
  });
}

describe('tab cap + start lifecycle (V-01/V-02)', () => {
  it('caps at 4 live tabs', () => {
    const tabs = Array.from({ length: MAX_TERMINAL_TABS }, () => liveTab());
    assert.equal(canAddTab(tabs), false);
    assert.equal(canAddTab(tabs.slice(0, 3)), true);
  });

  it('reserved → spawning → ready, host phases map across', () => {
    const t0 = reservedTab(scope, 80, 24);
    assert.equal(t0.phase, 'reserved');
    assert.equal(spawningTab(t0).phase, 'spawning');
    const t1 = liveTab();
    assert.equal(t1.phase, 'ready');
    assert.equal(inputSuspended(t1), false);
    assert.equal(mapHostPhase('alive'), 'ready');
    assert.equal(mapHostPhase('draining'), 'closing');
    assert.equal(mapHostPhase('exited'), 'exited');
    assert.equal(mapHostPhase('closed'), 'removed');
  });

  it('shell profile label is the path only', () => {
    assert.equal(shellProfileLabel(liveTab()), '/bin/zsh');
  });
});

describe('close grace (V-02/V-21)', () => {
  it('close suspends input immediately; repeat close is an idempotent no-op', () => {
    const closing = requestClose(liveTab());
    assert.equal(closing.phase, 'closing');
    assert.equal(inputSuspended(closing), true);
    assert.equal(phaseLabel(closing), 'closing…');
    assert.equal(requestClose(closing), closing);
  });

  it('forced outcome is labelled forced until the single Exit removes the tab', () => {
    const forced = applyCloseOutcome(requestClose(liveTab()), 'forced');
    assert.ok(/forced/.test(phaseLabel(forced)));
    assert.equal(applyExit(forced).phase, 'removed');
    assert.equal(applyCloseOutcome(liveTab(), 'removed').phase, 'removed');
  });
});

describe('scope-change confirm-or-preserve (V-03)', () => {
  it('live shells under another scope require confirmation', () => {
    const tabs = [liveTab()];
    assert.equal(scopeNeedsConfirm(tabs, nextScope), true);
    assert.equal(scopeNeedsConfirm(tabs, scope), false);
    assert.equal(scopeNeedsConfirm([], nextScope), false);
  });

  it('preserve keeps shells; close-all starts closing; cancel changes nothing', () => {
    const tabs = [liveTab()];
    const preserved = applyScopeDecision(tabs, 'preserve');
    assert.equal(preserved[0].preserved, true);
    assert.equal(preserved[0].phase, 'ready');
    const closing = applyScopeDecision(tabs, 'close-all');
    assert.equal(closing[0].phase, 'closing');
    assert.deepEqual(applyScopeDecision(tabs, 'cancel'), tabs);
  });
});

describe('output + selection sanitisation (V-19/V-23)', () => {
  it('OSC 52 payload is dropped before xterm/clipboard; OSC 8 label kept', () => {
    const osc52 = '\x1b]52;c;ZXZpbA==\x07hello';
    assert.equal(sanitizeTerminalOutput(osc52), 'hello');
    const osc8 = '\x1b]8;;https://example.com\x07link\x1b]8;;\x07 done';
    assert.equal(sanitizeTerminalOutput(osc8), 'link done');
  });

  it('selection to composer is secret-redacted and bounded', () => {
    const out = selectionToComposer('token = sk-abcdefghijklmnopqrstuvwxyz0123456789 done');
    assert.ok(out !== null && !out.includes('sk-abcdefghij'));
    assert.equal(selectionToComposer('   '), null);
    const long = selectionToComposer('x'.repeat(9000));
    assert.ok(long !== null && long.includes('chars omitted'));
  });
});

describe('resize guard (V-16)', () => {
  it('zero/hidden sizes are refused; oversize clamps to host bounds', () => {
    assert.equal(resizeGuard(0, 24).ok, false);
    assert.equal(resizeGuard(80, 0).ok, false);
    assert.deepEqual(resizeGuard(9999, 1), { ok: false, cols: 500, rows: 1 });
    assert.deepEqual(resizeGuard(9999, 999), { ok: true, cols: 500, rows: 300 });
    assert.deepEqual(resizeGuard(80, 24), { ok: true, cols: 80, rows: 24 });
  });
});
