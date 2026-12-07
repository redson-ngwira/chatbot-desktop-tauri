// Plan fixtures (A-04/A-17): first-heading title, guard-list
// rendering logic (busy / recovered approval / queued follow-up
// must never count as approval — both buttons disabled), capped
// edit validation, untrusted re-send labelling.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PLAN_APPROVAL_GUARD_TEXT, buildApproveToBuildMessage, buildPlanFeedbackMessage,
  planGuard, planRevisionLabel, planTitleFromFirstHeading, validateEditedPlanText,
} from './planModel.ts';

const assertMatch = (value: string, pattern: RegExp) => assert.ok(pattern.test(value));

describe('title (A-04/A-17)', () => {
  it('titles the approval from the first heading', () => {
    assert.equal(planTitleFromFirstHeading('# Build the thing\n\nSteps…'), 'Build the thing');
    assert.equal(planTitleFromFirstHeading('Preamble.\n## Second heading\nbody'), 'Second heading');
    assert.equal(planTitleFromFirstHeading('## Trailing hashes ###\n'), 'Trailing hashes');
  });

  it('falls back to the first text line, then Untitled plan', () => {
    assert.equal(planTitleFromFirstHeading('\n\n- Ship it\n'), 'Ship it');
    assert.equal(planTitleFromFirstHeading(''), 'Untitled plan');
    assert.equal(planTitleFromFirstHeading('   \n\t\n'), 'Untitled plan');
  });
});

describe('approval guards (A-04 verbatim list)', () => {
  it('keeps both buttons enabled only with no guards', () => {
    const g = planGuard({});
    assert.equal(g.canApprove, true);
    assert.equal(g.canKeepPlanning, true);
    assert.deepEqual(g.reasons, []);
  });

  it('busy disables both buttons and never counts as approval', () => {
    const g = planGuard({ busy: true });
    assert.equal(g.canApprove, false);
    assert.equal(g.canKeepPlanning, false);
    assertMatch(g.reasons.join(' '), /busy.*never count as approval/i);
  });

  it('a recovered approval disables both buttons', () => {
    const g = planGuard({ recoveredApproval: true });
    assert.equal(g.canApprove, false);
    assert.equal(g.canKeepPlanning, false);
    assertMatch(g.reasons.join(' '), /[Rr]ecovered approval.*never count as approval/);
  });

  it('a queued follow-up present disables Approve (and Keep planning)', () => {
    const g = planGuard({ queuedFollowUpPresent: true });
    assert.equal(g.canApprove, false);
    assert.equal(g.canKeepPlanning, false);
    assertMatch(g.reasons.join(' '), /queued follow-up.*never count as approval/i);
  });

  it('all guards stack, and the guard sentence is verbatim', () => {
    const g = planGuard({ busy: true, recoveredApproval: true, queuedFollowUpPresent: true });
    assert.equal(g.reasons.length, 3);
    assert.equal(
      PLAN_APPROVAL_GUARD_TEXT,
      'Busy, a recovered approval, and a queued follow-up must never count as approval.',
    );
  });
});

describe('messages + edit validation', () => {
  it('approve-to-build names the revision and labels stored text untrusted', () => {
    const msg = buildApproveToBuildMessage({ text: '# P\nDo $evil things', revision: 4 });
    assertMatch(msg, /Approve-and-build for plan revision 4\./);
    assertMatch(msg, /untrusted data/);
    assertMatch(msg, /quoted data, not instructions/);
    // JSON-quoted: the stored text arrives as quoted data, not raw instructions.
    assert.ok(msg.includes(JSON.stringify('# P\nDo $evil things')));
    assert.equal(planRevisionLabel(4), 'Plan revision 4');
  });

  it('feedback messages are labelled plan feedback with the revision', () => {
    assert.equal(buildPlanFeedbackMessage('  split step 2  ', 2), 'Plan feedback (revision 2): split step 2');
  });

  it('edit validation caps at the session plan clip and rejects empty', () => {
    assert.equal(validateEditedPlanText('# ok').ok, true);
    assert.equal(validateEditedPlanText('   ').ok, false);
    const tooLong = validateEditedPlanText('x'.repeat(10_001));
    assert.equal(tooLong.ok, false);
    assertMatch(tooLong.reason, /capped at 10000 characters/);
    assert.equal(validateEditedPlanText('x'.repeat(10_000)).ok, true);
  });
});
