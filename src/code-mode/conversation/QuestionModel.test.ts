// C-47 pending-question mapping: coordinator shape → card request
// (non-blocking default, countdown seconds from timeoutMs), and
// card submissions → {optionIds, text?} answers.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  answerFromCardText, questionAutoContinueSeconds,
  questionRemainingSeconds, questionRequestOf, toggleOptionId,
  type PendingQuestion,
} from './QuestionModel.ts';

const pending: PendingQuestion = {
  callId: 'q1',
  question: 'Which env?',
  options: [{ id: 'a', label: 'Staging' }, { id: 'b', label: 'Prod' }],
  multiSelect: false,
};

describe('questionRequestOf (C-47)', () => {
  it('non-blocking by default, choices verbatim, other allowed', () => {
    const req = questionRequestOf(pending);
    assert.equal(req.blocking, false);
    assert.equal(req.allowOther, true);
    assert.deepEqual(req.choices, pending.options);
    assert.equal(req.multiSelect, false);
    assert.equal(req.autoContinueSeconds, undefined);
  });

  it('producer blocking flag is honoured when present', () => {
    assert.equal(questionRequestOf({ ...pending, blocking: true }).blocking, true);
    assert.equal(questionRequestOf({ ...pending, allowOther: false }).allowOther, false);
    assert.equal(questionAutoContinueSeconds(null), undefined);
  });

  it('timeoutMs drives countdown seconds (60s/5m/10m presets)', () => {
    assert.equal(questionAutoContinueSeconds(60_000), 60);
    assert.equal(questionAutoContinueSeconds(300_000), 300);
    assert.equal(questionAutoContinueSeconds(600_000), 600);
    assert.equal(questionAutoContinueSeconds(1500), 2);
    assert.equal(questionAutoContinueSeconds(undefined), undefined);
    assert.equal(questionAutoContinueSeconds(0), undefined);
    assert.equal(questionRemainingSeconds(10_000, 4_000), 6);
    assert.equal(questionRemainingSeconds(10_000, 99_000), 0);
    const req = questionRequestOf({ ...pending, timeoutMs: 300_000 });
    assert.equal(req.autoContinueSeconds, 300);
  });
});

describe('answer mapping (C-47)', () => {
  it('matching label becomes that option id (both spellings)', () => {
    assert.deepEqual(answerFromCardText(pending, 'Prod'), {
      selectedOptionIds: ['b'], optionIds: ['b'],
    });
  });

  it('free text becomes text with no option ids', () => {
    assert.deepEqual(answerFromCardText(pending, 'QA env'), {
      selectedOptionIds: [], optionIds: [], text: 'QA env',
    });
  });

  it('multi-select toggle adds/removes ids in order', () => {
    assert.deepEqual(toggleOptionId([], 'a'), ['a']);
    assert.deepEqual(toggleOptionId(['a', 'b'], 'a'), ['b']);
    assert.deepEqual(toggleOptionId(['a'], 'b'), ['a', 'b']);
  });
});
