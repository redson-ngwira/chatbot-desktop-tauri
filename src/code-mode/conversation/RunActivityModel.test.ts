// RunActivity model oracles (E10/E11/E12/E14; G-47/S-26): derived
// text from (busy, liveTool.state, approvals), the pinned
// Working (elapsed • esc to interrupt) format, busy-only ticking,
// truncation priority, stale phrasing, and reduced-motion CSS.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NO_OUTPUT_AFTER_MS, RUN_ACTIVITY_CSS, deriveRunActivity, formatElapsed,
  runActivityShouldTick, type RunActivityFacts,
} from './RunActivityModel.ts';

const facts = (over: Partial<RunActivityFacts> = {}): RunActivityFacts => ({
  busy: true,
  startedAtMs: 0,
  nowMs: 65_000,
  ...over,
});

describe('E10 pinned format', () => {
  it('renders Working (1m 05s • esc to interrupt)', () => {
    const view = deriveRunActivity(facts());
    assert.equal(view.visible, true);
    assert.equal(view.state, 'running');
    assert.equal(view.dataState, 'running');
    assert.equal(view.line, 'Working (1m 05s • esc to interrupt)');
    assert.equal(view.segment, ' (1m 05s • esc to interrupt)');
    assert.equal(view.elapsedLabel, '1m 05s');
  });

  it('elapsed formats are 0s / 1m 05s / 1h 00m 00s, floored', () => {
    assert.equal(formatElapsed(0), '0s');
    assert.equal(formatElapsed(5_999), '5s');
    assert.equal(formatElapsed(59_000), '59s');
    assert.equal(formatElapsed(60_000), '1m 00s');
    assert.equal(formatElapsed(65_900), '1m 05s');
    assert.equal(formatElapsed(3_600_000), '1h 00m 00s');
    assert.equal(formatElapsed(3_661_000), '1h 01m 01s');
    assert.equal(formatElapsed(-5), '0s');
  });

  it('a live-tool summary becomes the derived verb phrase, single-lined', () => {
    const view = deriveRunActivity(facts({ liveToolSummary: 'Reading\r\nsrc/x.ts' }));
    assert.equal(view.text, 'Reading src/x.ts');
    assert.ok(view.line.startsWith('Reading src/x.ts ('));
  });

  it('pending live tool derives the preparing state', () => {
    const view = deriveRunActivity(facts({ liveToolState: 'pending' }));
    assert.equal(view.state, 'preparing');
    assert.equal(view.text, 'Preparing…');
  });
});

describe('busy-only ticking (G-47)', () => {
  it('idle is invisible and never ticks', () => {
    const view = deriveRunActivity(facts({ busy: false }));
    assert.equal(view.visible, false);
    assert.equal(view.line, '');
    assert.equal(runActivityShouldTick({ busy: false }), false);
  });

  it('busy ticks; stopping ticks until settlement', () => {
    assert.equal(runActivityShouldTick({ busy: true }), true);
    assert.equal(runActivityShouldTick({ busy: false, stopping: true }), true);
  });
});

describe('precedence: action-required > stopping > retrying > running (E11/E14/E9)', () => {
  it('approval overrides running and drops the interrupt hint (Esc skips there)', () => {
    const view = deriveRunActivity(facts({
      approvalsPending: 1,
      retrying: { attempt: 2, maxAttempts: 5 },
    }));
    assert.equal(view.state, 'awaiting-approval');
    assert.equal(view.text, 'Waiting for your approval');
    assert.equal(view.segment, ' (1m 05s)');
    assert.ok(!view.line.includes('esc to interrupt'));
  });

  it('stopping claims only stopping, never stopped', () => {
    const view = deriveRunActivity(facts({ stopping: true }));
    assert.equal(view.state, 'stopping');
    assert.equal(view.text, 'Stopping…');
    assert.ok(!view.line.includes('Stopped'));
    assert.ok(!view.line.toLowerCase().includes('killed'));
  });

  it('retrying names cause and attempt (Reconnecting… n/m shape)', () => {
    const plain = deriveRunActivity(facts({ retrying: { attempt: 2, maxAttempts: 5 } }));
    assert.equal(plain.state, 'retrying');
    assert.equal(plain.text, 'Reconnecting… 2/5');
    const caused = deriveRunActivity(facts({
      retrying: { attempt: 3, maxAttempts: 5, causeClass: 'connect' },
    }));
    assert.equal(caused.text, 'Reconnecting (connect)… 3/5');
  });
});

describe('E12 stale phrasing', () => {
  it('past the threshold the line states silence duration only', () => {
    const view = deriveRunActivity(facts({
      nowMs: 120_000,
      lastOutputAtMs: 120_000 - 45_000,
    }));
    assert.equal(view.stale, true);
    assert.equal(view.noOutputMs, 45_000);
    assert.ok(view.text.includes('no output for 45s'));
    assert.ok(!view.line.toLowerCase().includes('hung'));
    // The pinned segment survives the stale suffix.
    assert.ok(view.line.includes('• esc to interrupt'));
  });

  it('at exactly the threshold it is not yet stale (strictly past)', () => {
    const view = deriveRunActivity(facts({
      nowMs: NO_OUTPUT_AFTER_MS,
      startedAtMs: 0,
      lastOutputAtMs: 0,
    }));
    assert.equal(view.stale, false);
  });
});

describe('truncation priority (G-47)', () => {
  it('interrupt hint + elapsed can never be truncated away', () => {
    const core = deriveRunActivity(facts()).line;
    const view = deriveRunActivity(facts({
      backgroundSummary: '1 background terminal running',
      hookText: 'hook detail here',
      maxChars: core.length,
    }));
    assert.equal(view.line, core);
    assert.deepEqual(view.truncatedParts, ['background', 'hook']);
  });

  it('extras append background before hook when they fit', () => {
    const view = deriveRunActivity(facts({
      backgroundSummary: '1 background terminal',
      hookText: 'hook detail',
    }));
    assert.ok(view.line.endsWith('· 1 background terminal · hook detail'));
    assert.deepEqual(view.truncatedParts, []);
  });

  it('background wins the budget over hook text', () => {
    const core = deriveRunActivity(facts()).line;
    const view = deriveRunActivity(facts({
      backgroundSummary: 'bg',
      hookText: 'a much longer hook text',
      maxChars: core.length + ' · bg'.length,
    }));
    assert.ok(view.extras.includes('bg'));
    assert.deepEqual(view.truncatedParts, ['hook']);
  });
});

describe('E11 motion / OS setting', () => {
  it('animation targets data-state running rows only', () => {
    assert.ok(RUN_ACTIVITY_CSS.includes('.cm-run-activity[data-state="running"]'));
    assert.ok(RUN_ACTIVITY_CSS.includes('@keyframes'));
    assert.ok(!RUN_ACTIVITY_CSS.includes('[data-state="idle"]'));
  });

  it('reduced-motion media query makes running static; OS wins, no toggle hook', () => {
    assert.ok(RUN_ACTIVITY_CSS.includes('@media (prefers-reduced-motion: reduce)'));
    assert.ok(RUN_ACTIVITY_CSS.includes('animation:none'));
  });
});
