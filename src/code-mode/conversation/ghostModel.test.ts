// C-52 ghost suggestion machine: seam normalisation (S2-18),
// empty-buffer-only rendering, Tab/Right accept, Enter never
// accepts/sends, Esc dismiss, typing replaces instantly.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decideGhostKey, ghostFromSeam, ghostTextForDraft, resolveGhostFromSeam,
} from './ghostModel.ts';

describe('ghostFromSeam (S2-18 provider shapes)', () => {
  it('absent provider = explicit null, never fabricated', () => {
    assert.equal(ghostFromSeam(undefined), null);
    assert.equal(ghostFromSeam(null), null);
    assert.equal(ghostFromSeam(''), null);
    assert.equal(ghostFromSeam(() => null), null);
    assert.equal(ghostFromSeam({ suggest: () => undefined }), null);
  });

  it('string, object, function and suggest() seams all normalise', () => {
    assert.deepEqual(ghostFromSeam('continue'), { text: 'continue' });
    assert.deepEqual(ghostFromSeam({ text: 'ship it', source: 'prompt-index', reason: 'recent' }),
      { text: 'ship it', source: 'prompt-index', reason: 'recent' });
    assert.deepEqual(ghostFromSeam(() => ({ text: 'next' })), { text: 'next' });
    assert.deepEqual(ghostFromSeam({ getSuggestion: () => 'go' }), { text: 'go' });
  });

  it('a throwing provider reads as no suggestion (honest empty)', () => {
    assert.equal(ghostFromSeam(() => { throw new Error('boom'); }), null);
  });

  it('landed S2-18 SuggestionResult wrapper unwraps; empty status is null', () => {
    const provider = () => ({
      status: 'suggestion',
      suggestion: { text: 'next prompt', source: 'prompt-index', reason: 'recent-prompt:t1', kind: 'prompt' },
    });
    assert.deepEqual(ghostFromSeam(provider, ''),
      { text: 'next prompt', source: 'prompt-index', reason: 'recent-prompt:t1', kind: 'prompt' });
    assert.equal(ghostFromSeam(() => ({ status: 'empty', reason: 'no-prior-prompts' }), ''), null);
  });

  it('landed provider receives {buffer}; async results resolve explicitly', async () => {
    const seen: string[] = [];
    const provider = (input: { buffer: string }) => {
      seen.push(input.buffer);
      return Promise.resolve({ status: 'empty', reason: 'buffer-not-empty' });
    };
    assert.equal(ghostFromSeam(provider, 'x'), null); // sync path: promise = pending
    assert.equal(await resolveGhostFromSeam(provider, 'x'), null);
    assert.deepEqual(seen, ['x', 'x']);
    const asyncHit = async () => ({ status: 'suggestion', suggestion: { text: 'async next' } });
    assert.deepEqual(await resolveGhostFromSeam(asyncHit, ''), { text: 'async next' });
  });
});

describe('ghost visibility + key machine (C-52)', () => {
  const suggestion = { text: 'run the tests' };

  it('shows only for the empty buffer; typing replaces instantly', () => {
    assert.equal(ghostTextForDraft('', suggestion), 'run the tests');
    assert.equal(ghostTextForDraft('r', suggestion), null);
    assert.equal(ghostTextForDraft('', null), null);
  });

  it('Tab and Right accept as editable text', () => {
    assert.deepEqual(decideGhostKey({ key: 'Tab', ghost: 'run the tests' }),
      { action: 'accept', text: 'run the tests' });
    assert.deepEqual(decideGhostKey({ key: 'ArrowRight', ghost: 'run the tests', caretAtEnd: true }),
      { action: 'accept', text: 'run the tests' });
  });

  it('bare Enter NEVER accepts or sends the ghost', () => {
    assert.deepEqual(decideGhostKey({ key: 'Enter', ghost: 'run the tests' }),
      { action: 'ignore' });
  });

  it('Esc dismisses; repeat/composing keys never accept', () => {
    assert.deepEqual(decideGhostKey({ key: 'Escape', ghost: 'run the tests' }),
      { action: 'dismiss' });
    assert.deepEqual(decideGhostKey({ key: 'Tab', ghost: 'x', repeat: true }),
      { action: 'ignore' });
    assert.deepEqual(decideGhostKey({ key: 'Tab', ghost: 'x', isComposing: true }),
      { action: 'ignore' });
    assert.deepEqual(decideGhostKey({ key: 'Tab', ghost: null }), { action: 'ignore' });
  });
});
