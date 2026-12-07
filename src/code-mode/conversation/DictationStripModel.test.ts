// C-32 dictation/editor model: state machine honesty (no seam =
// named unavailable), mute/stop visibility rules, editor
// round-trip empty-file rule, caret append. No fake transcription:
// text enters only via explicit seam results.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));
import {
  appendAtCaret, applyEditorRoundTrip, dictationStateLabel,
  initialDictationState, reduceDictation, EDITOR_UNAVAILABLE_REASON,
  SPEECH_UNAVAILABLE_REASON, type SpeechSeam,
} from './DictationStripModel.ts';

const seam: SpeechSeam = {
  start: async () => undefined,
  stop: async () => undefined,
};

describe('dictation state machine (C-32)', () => {
  it('no RP-U22 seam = named unavailable end state', () => {
    assert.equal(initialDictationState(undefined), 'unavailable');
    assert.equal(initialDictationState(null), 'unavailable');
    assert.equal(initialDictationState({ ...seam, available: false }), 'unavailable');
    match_(dictationStateLabel('unavailable'), /RP-U22/);
    match_(SPEECH_UNAVAILABLE_REASON, /isn’t available/);
  });

  it('connecting → active → muted → active → idle via visible events', () => {
    assert.equal(initialDictationState(seam), 'idle');
    assert.equal(reduceDictation('idle', { type: 'start' }).state, 'connecting');
    assert.equal(reduceDictation('connecting', { type: 'started' }).state, 'active');
    assert.equal(reduceDictation('active', { type: 'toggle-mute' }).state, 'muted');
    assert.equal(reduceDictation('muted', { type: 'toggle-mute' }).state, 'active');
    assert.equal(reduceDictation('muted', { type: 'stop' }).state, 'idle');
    assert.equal(reduceDictation('active', { type: 'stop' }).state, 'idle');
  });

  it('start failure names the cause; mute/stop are no-ops when idle', () => {
    const failed = reduceDictation('connecting', { type: 'start-failed', message: 'permission denied' });
    assert.equal(failed.state, 'error');
    match_(failed.notice, /permission denied/);
    assert.equal(reduceDictation('idle', { type: 'toggle-mute' }).state, 'idle');
    match_(dictationStateLabel('muted'), /[Mm]uted/);
    match_(EDITOR_UNAVAILABLE_REASON, /RP-U23/);
  });
});

describe('editor round-trip + caret append (C-32)', () => {
  it('empty editor file = no change + named notice', () => {
    const r = applyEditorRoundTrip('my draft', '');
    assert.equal(r.text, 'my draft');
    assert.equal(r.changed, false);
    match_(r.notice ?? '', /empty file.*unchanged/);
  });

  it('edited text replaces the buffer; identical text is a no-change', () => {
    assert.deepEqual(applyEditorRoundTrip('a', 'b'), { text: 'b', changed: true, notice: null });
    const same = applyEditorRoundTrip('a', 'a');
    assert.equal(same.changed, false);
    match_(same.notice ?? '', /no changes/);
  });

  it('dictated text appends at the caret with single-space separation', () => {
    assert.deepEqual(appendAtCaret('hello', 5, 'world'), { text: 'hello world', caret: 11 });
    assert.deepEqual(appendAtCaret('', 0, 'hi'), { text: 'hi', caret: 2 });
    assert.deepEqual(appendAtCaret('hello ', 6, 'world'), { text: 'hello world', caret: 11 });
    assert.deepEqual(appendAtCaret('keep', 2, ''), { text: 'keep', caret: 2 });
  });
});
