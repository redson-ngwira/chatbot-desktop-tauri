// Goal-chip model fixtures (T-16): disarmed-on-load arming, Resume
// re-arms, disable-on-first-click, Round n/max text only when the
// seam supplies both numbers, completed goals render nothing, and
// CAS-style save errors surface inline.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  deriveGoalChipModel, goalArmingReducer, goalSaveErrorMessage, goalTextOf,
  initialGoalArming, roundLabel, shortObjective,
} from './goalModel.ts';

describe('goal chip visibility and labels (T-16)', () => {
  it('renders nothing without a goal, with blank text, or when complete', () => {
    assert.equal(deriveGoalChipModel(null, false).visible, false);
    assert.equal(deriveGoalChipModel(undefined, true).visible, false);
    assert.equal(deriveGoalChipModel({ text: '   ' }, false).visible, false);
    assert.equal(
      deriveGoalChipModel({ text: 'Ship it', phase: 'complete' }, true).visible,
      false,
    );
  });

  it('landed minimal record: objective label, disarmed shows Resume', () => {
    const model = deriveGoalChipModel({ text: 'Ship the feature', updatedAt: 5 }, false);
    assert.equal(model.visible, true);
    assert.equal(model.objective, 'Ship the feature');
    assert.equal(model.phaseLabel, 'Paused');
    assert.equal(model.showResume, true);
    assert.equal(model.showPause, false);
    assert.equal(model.roundLabel, null); // never invented
    const armed = deriveGoalChipModel({ text: 'Ship the feature' }, true);
    assert.equal(armed.phaseLabel, 'Active');
    assert.equal(armed.showPause, true);
  });

  it('seam-supplied phase/round/blocked reason surface verbatim', () => {
    const blocked = deriveGoalChipModel({
      objective: 'Ship it', phase: 'blocked', blockedReason: 'Waiting on credentials',
      round: 3, maxRounds: 10,
    }, false);
    assert.equal(blocked.phaseLabel, 'Blocked');
    assert.equal(blocked.blockedReason, 'Waiting on credentials');
    assert.equal(blocked.roundLabel, 'Round 3/10');
    assert.equal(roundLabel({ round: 2 }), null);
    assert.equal(roundLabel({ maxRounds: 5 }), null);
    assert.equal(roundLabel({ round: 2, maxRounds: 5 }), 'Round 2/5');
  });

  it('objective text collapses whitespace and shortens with the full text kept', () => {
    assert.equal(goalTextOf({ text: '  ship   it\nnow ' }), 'ship it now');
    assert.equal(shortObjective('short'), 'short');
    const long = shortObjective('word '.repeat(30));
    assert.ok(long.length <= 56);
    assert.ok(/…$/.test(long));
  });
});

describe('arming reducer: load disarmed, first click wins (T-16)', () => {
  it('initial load state is disarmed', () => {
    assert.equal(initialGoalArming.armed, false);
    assert.equal(initialGoalArming.pending, false);
  });

  it('resume arms, pause disarms, pending blocks a second gesture', () => {
    const resumed = goalArmingReducer(initialGoalArming, { type: 'resume' });
    assert.equal(resumed.armed, true);
    const paused = goalArmingReducer(resumed, { type: 'pause' });
    assert.equal(paused.armed, false);
    const pending = goalArmingReducer(initialGoalArming, { type: 'submit-start' });
    assert.equal(pending.pending, true);
    assert.equal(goalArmingReducer(pending, { type: 'resume' }), pending);
    const simultaneousGuard = goalArmingReducer(pending, { type: 'submit-start' });
    assert.equal(simultaneousGuard, pending);
  });

  it('submit error keeps the goal visible with the inline error; ok clears', () => {
    const pending = goalArmingReducer(initialGoalArming, { type: 'submit-start' });
    const failed = goalArmingReducer(pending, { type: 'submit-error', error: 'revision conflict' });
    assert.equal(failed.pending, false);
    assert.equal(failed.error, 'revision conflict');
    const ok = goalArmingReducer(failed, { type: 'submit-ok' });
    assert.equal(ok.error, null);
    assert.equal(ok.editing, false);
    const reset = goalArmingReducer(resumedState(), { type: 'reset' });
    assert.equal(reset.armed, false);
  });

  function resumedState() {
    return goalArmingReducer(initialGoalArming, { type: 'resume' });
  }
});

describe('goalSaveErrorMessage (CAS inline surfacing)', () => {
  it('boolean seam: false is a revision-conflict message, true is fine', () => {
    assert.equal(goalSaveErrorMessage(true), null);
    assert.equal(goalSaveErrorMessage(undefined), null);
    assert.ok(/revision conflict/.test(goalSaveErrorMessage(false) ?? ''));
  });

  it('object/string seam results surface their code or message', () => {
    assert.equal(goalSaveErrorMessage({ ok: false, code: 'goal-rev-mismatch' }), 'goal-rev-mismatch');
    assert.equal(goalSaveErrorMessage({ ok: false, error: 'stale revision' }), 'stale revision');
    assert.equal(goalSaveErrorMessage({ ok: true }), null);
    assert.equal(goalSaveErrorMessage('custom failure'), 'custom failure');
  });
});
