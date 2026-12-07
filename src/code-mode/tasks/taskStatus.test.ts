// Status-derivation fixtures (T-02/T-03/T-14/T-15): every precedence
// pair, done-unseen clearing on view, stopping posture, the >30s
// no-output readout, honest unknown, and inbox grouping/counts.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TaskSummary } from '../store/summaries.ts';
import {
  derivePendingInbox, deriveTaskStatus, formatElapsedMs, NO_OUTPUT_THRESHOLD_MS,
} from './taskStatus.ts';

function summary(over: Partial<TaskSummary> = {}): TaskSummary {
  return { id: 't1', title: 'Task one', derivedStatus: 'running', pendingCount: 0, ...over };
}

describe('deriveTaskStatus precedence (T-02)', () => {
  it('plan awaiting review outranks running under its own label', () => {
    const view = deriveTaskStatus(summary(), { planAwaitingReview: true });
    assert.equal(view.kind, 'plan-awaiting-review');
    assert.equal(view.label, 'Plan awaiting review');
    assert.equal(view.actionRequired, true);
    assert.ok(view.rank < deriveTaskStatus(summary()).rank);
  });

  it('approval outranks running; plan outranks approval', () => {
    const approval = deriveTaskStatus(summary(), { pendingApproval: true });
    assert.equal(approval.kind, 'action-required');
    assert.equal(approval.label, 'Approval needed');
    const both = deriveTaskStatus(summary(), {
      pendingApproval: true, planAwaitingReview: true,
    });
    assert.equal(both.kind, 'plan-awaiting-review');
    assert.equal(both.rank, approval.rank);
  });

  it('action-required outranks stopping; stopping outranks plain running label', () => {
    const stopping = deriveTaskStatus(summary(), { stopping: true });
    assert.equal(stopping.kind, 'stopping');
    assert.equal(stopping.label, 'Stopping…');
    assert.equal(stopping.stopLabel, 'Stopping…');
    assert.equal(stopping.running, true);
    const action = deriveTaskStatus(summary(), { stopping: true, pendingApproval: true });
    assert.equal(action.kind, 'action-required');
  });

  it('settlement clears stopping: derived done wins over the flag', () => {
    const view = deriveTaskStatus(
      summary({ derivedStatus: 'done' }), { stopping: true }, { activeTaskId: 't1' },
    );
    assert.equal(view.kind, 'done');
    assert.equal(view.stopLabel, null);
  });

  it('running outranks done-unseen tier; interrupted never reads running', () => {
    const running = deriveTaskStatus(summary());
    assert.equal(running.kind, 'running');
    assert.equal(running.label, 'Running');
    assert.equal(running.stopLabel, 'Stop');
    assert.ok(running.rank < 2);
    const interrupted = deriveTaskStatus(summary(), { interrupted: true });
    assert.equal(interrupted.kind, 'interrupted');
    assert.equal(interrupted.label, 'Interrupted');
    assert.equal(interrupted.running, false);
  });

  it('parked follow-up alone is not action-required on the row', () => {
    const view = deriveTaskStatus(
      summary({ derivedStatus: 'done' }),
      { parkedFollowUp: true, pendingApproval: false },
      { activeTaskId: 't1' },
    );
    assert.equal(view.kind, 'done');
    assert.equal(view.pendingCount, 1);
  });

  it('summary-only pendingCount gets the generic label, not an invented approval', () => {
    const view = deriveTaskStatus(summary({ pendingCount: 2 }));
    assert.equal(view.kind, 'action-required');
    assert.equal(view.label, 'Action needed');
    assert.equal(view.pendingCount, 2);
  });
});

describe('done-unseen lifecycle (T-02/T-03)', () => {
  it('completed while not selected reads done-unseen, cleared by viewing', () => {
    const done = summary({ derivedStatus: 'done' });
    const unseen = deriveTaskStatus(done);
    assert.equal(unseen.kind, 'done-unseen');
    assert.equal(unseen.label, 'Done unseen');
    assert.equal(deriveTaskStatus(done, {}, { activeTaskId: 't1' }).kind, 'done');
    assert.equal(deriveTaskStatus(done, {}, { viewedTaskIds: ['t1'] }).kind, 'done');
    assert.equal(deriveTaskStatus(done, {}, { viewedTaskIds: new Set(['t1']) }).kind, 'done');
    assert.equal(deriveTaskStatus(done, {}, { viewedTaskIds: ['other'] }).kind, 'done-unseen');
    assert.ok(unseen.rank < deriveTaskStatus(done, {}, { activeTaskId: 't1' }).rank);
  });
});

describe('stale readout and elapsed honesty (T-14/B3/B6)', () => {
  it('silent running row states the duration past 30s, plain at 30s', () => {
    const now = 100_000;
    const at30 = deriveTaskStatus(summary(), {
      lastOutputAtMs: now - NO_OUTPUT_THRESHOLD_MS,
    }, { nowMs: now });
    assert.equal(at30.label, 'Running');
    assert.equal(at30.silenceSeconds, 30);
    const past = deriveTaskStatus(summary(), {
      lastOutputAtMs: now - 47_900,
    }, { nowMs: now });
    assert.equal(past.label, 'Running · no output for 47s');
    assert.equal(past.silenceSeconds, 47);
    const fresh = deriveTaskStatus(summary(), { lastOutputAtMs: now - 5_000 }, { nowMs: now });
    assert.equal(fresh.label, 'Running');
  });

  it('unknown status invents no elapsed; supplied elapsed formats honestly', () => {
    const unknown = deriveTaskStatus(summary({ derivedStatus: 'unknown' }));
    assert.equal(unknown.kind, 'unknown');
    assert.equal(unknown.elapsedMs, undefined);
    const withElapsed = deriveTaskStatus(summary({ elapsedMs: 65_000 }));
    assert.equal(withElapsed.elapsedMs, 65_000);
    assert.equal(formatElapsedMs(undefined), undefined);
    assert.equal(formatElapsedMs(-1), undefined);
    assert.equal(formatElapsedMs(9_000), '9s');
    assert.equal(formatElapsedMs(65_000), '1m 05s');
    assert.equal(formatElapsedMs(3_725_000), '1h 02m');
  });

  it('failed passes through with pending count from flags', () => {
    const view = deriveTaskStatus(
      summary({ derivedStatus: 'failed' }),
      { pendingApproval: true },
    );
    assert.equal(view.actionRequired, true); // approval still outranks failed
    const plain = deriveTaskStatus(summary({ derivedStatus: 'failed' }));
    assert.equal(plain.kind, 'failed');
    assert.equal(plain.label, 'Failed');
  });
});

describe('derivePendingInbox (T-04)', () => {
  it('groups approvals, plans and parked follow-ups by owning task', () => {
    const derivation = derivePendingInbox([
      {
        summary: summary({ id: 'a', title: 'Alpha' }),
        pendingApproval: true, pendingCallId: 'c1', pendingTool: 'write_file',
      },
      {
        summary: summary({ id: 'b', title: 'Beta', derivedStatus: 'running' }),
        parkedFollowUp: true, pendingApproval: false,
      },
      {
        summary: summary({ id: 'c', title: 'Gamma' }),
        planAwaitingReview: true,
      },
      { summary: summary({ id: 'd', title: 'Done task', derivedStatus: 'done' }) },
    ], { activeTaskId: 'a' });
    assert.equal(derivation.pendingRowCount, 3);
    assert.equal(derivation.doneUnseenCount, 1);
    assert.deepEqual(derivation.groups.map((g) => g.taskId), ['c', 'a', 'b']);
    const approval = derivation.rows.find((row) => row.kind === 'approval');
    assert.equal(approval?.callId, 'c1');
    assert.equal(approval?.tool, 'write_file');
    assert.equal(
      derivation.rows.find((row) => row.kind === 'plan')?.label,
      'Plan awaiting review',
    );
  });

  it('empty inbox derivation is honestly empty', () => {
    const derivation = derivePendingInbox([
      { summary: summary({ derivedStatus: 'done' }), pendingApproval: false },
    ], { activeTaskId: 't1' });
    assert.equal(derivation.pendingRowCount, 0);
    assert.equal(derivation.doneUnseenCount, 0);
    assert.deepEqual(derivation.groups, []);
  });
});
