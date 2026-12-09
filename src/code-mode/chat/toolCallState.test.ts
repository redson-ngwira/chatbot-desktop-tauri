import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deriveToolCallState, isPastTenseVerb } from './toolCallState.ts';

// State must come only from fields present on the row / caller
// facts: no producer writes queued/cancelled stats today, so those
// states exist only when such a stat literally arrives.
describe('deriveToolCallState', () => {
  it('maps the host status stats', () => {
    assert.equal(deriveToolCallState({ stat: 'done' }), 'done');
    assert.equal(deriveToolCallState({ stat: 'error' }), 'failed');
    assert.equal(deriveToolCallState({ stat: 'waiting' }), 'approval');
  });
  it('maps approval/failed/cancelled/queued synonyms', () => {
    assert.equal(deriveToolCallState({ stat: 'needs_approval' }), 'approval');
    assert.equal(deriveToolCallState({ stat: 'failed' }), 'failed');
    assert.equal(deriveToolCallState({ stat: 'cancelled' }), 'cancelled');
    assert.equal(deriveToolCallState({ stat: 'queued' }), 'queued');
    assert.equal(deriveToolCallState({ stat: 'running' }), 'running');
  });
  it('treats a numeric diff stat as done', () => {
    assert.equal(deriveToolCallState({ stat: '+88' }), 'done');
    assert.equal(deriveToolCallState({ stat: '+6 -5' }), 'done');
    assert.equal(deriveToolCallState({ stat: '-4' }), 'done');
  });
  it('is case/space tolerant on stat', () => {
    assert.equal(deriveToolCallState({ stat: ' Done ' }), 'done');
    assert.equal(deriveToolCallState({ stat: 'ERROR' }), 'failed');
  });
  it('stat evidence beats the running fallback', () => {
    assert.equal(deriveToolCallState({ stat: 'error' }, { running: true }), 'failed');
    assert.equal(deriveToolCallState({ stat: '+3' }, { running: true }), 'done');
  });
  it('falls back to running only from the caller fact', () => {
    assert.equal(deriveToolCallState({}, { running: true }), 'running');
    assert.equal(deriveToolCallState({ stat: 'explored' }, { running: true }), 'running');
  });
  it('pending approval beats stat evidence', () => {
    assert.equal(deriveToolCallState({ stat: 'done' }, { pendingApproval: true }), 'approval');
    assert.equal(deriveToolCallState({}, { pendingApproval: true }), 'approval');
  });
  it('stays unknown without evidence (never fabricates done)', () => {
    assert.equal(deriveToolCallState({}), 'unknown');
    assert.equal(deriveToolCallState({ stat: 'explored' }), 'unknown');
    assert.equal(deriveToolCallState({ verb: 'Exploring' }), 'unknown');
  });
});

describe('isPastTenseVerb', () => {
  it('greys -ed verbs and irregulars', () => {
    for (const verb of ['Edited', 'Searched files', 'Explored', 'Completed', 'Ran', 'Wrote', 'Declined']) {
      assert.equal(isPastTenseVerb(verb), true, verb);
    }
  });
  it('keeps progressive verbs full-strength', () => {
    for (const verb of ['Running', 'Exploring', 'Planning next moves', 'Searching']) {
      assert.equal(isPastTenseVerb(verb), false, verb);
    }
  });
  it('handles blank verbs', () => {
    assert.equal(isPastTenseVerb(''), false);
    assert.equal(isPastTenseVerb('   '), false);
  });
});
