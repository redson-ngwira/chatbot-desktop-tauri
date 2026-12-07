// MentionToken fixtures (C-16/C-17/C-18): caret token binding,
// insert at caret, per-occurrence replacement, atomic range
// survival across edits, paste placeholder expansion/no-leak.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activeMentionAt, applyEditToRanges, expandPastePlaceholders,
  insertMentionAtCaret, makePastePlaceholder, parseAtomicTokens,
  replaceTokenRange,
} from './MentionToken.ts';

describe('activeMentionAt (C-16)', () => {
  it('binds at start, after space, and mid-token', () => {
    assert.deepEqual(activeMentionAt('@src/a', 6),
      { start: 0, end: 6, query: 'src/a' });
    assert.deepEqual(activeMentionAt('see @src', 8),
      { start: 4, end: 8, query: 'src' });
    assert.deepEqual(activeMentionAt('see @', 5),
      { start: 4, end: 5, query: '' });
  });

  it('does not bind inside a word or after a paste token', () => {
    assert.equal(activeMentionAt('mail a@b', 8), null);
    assert.equal(activeMentionAt('plain text', 5), null);
    assert.equal(activeMentionAt('@a b', 4), null);
  });
});

describe('insertMentionAtCaret (C-16)', () => {
  it('replaces the caret token and adds one separator', () => {
    // Mid-token caret with non-space text after: separator inserted.
    const r = insertMentionAtCaret('look @srdone', 8, '@src/a.ts');
    assert.equal(r.text, 'look @src/a.ts done');
    assert.equal(r.text.slice(r.caret - 1, r.caret), ' ');
    // Existing space after the token counts as the one separator.
    const spaced = insertMentionAtCaret('look @sr done', 8, '@src/a.ts');
    assert.equal(spaced.text, 'look @src/a.ts done');
    assert.equal(spaced.text[spaced.caret], ' ');
  });

  it('inserts at a bare caret with no duplicate separator', () => {
    const r = insertMentionAtCaret('hi there', 3, 'src/b.ts');
    assert.equal(r.text, 'hi @src/b.ts there');
  });

  it('Esc-scope: replacing one occurrence leaves an identical twin intact', () => {
    const text = '@a.ts and @a.ts';
    const tokens = parseAtomicTokens(text);
    assert.equal(tokens.length, 2);
    const replaced = replaceTokenRange(text, tokens[1], '@b.ts');
    assert.equal(replaced.text, '@a.ts and @b.ts');
    const replacedFirst = replaceTokenRange(text, tokens[0], '@b.ts');
    assert.equal(replacedFirst.text, '@b.ts and @a.ts');
  });
});

describe('atomic ranges survive edits (C-17)', () => {
  it('an edit before a token shifts it', () => {
    const tokens = parseAtomicTokens('x @a.ts y');
    const shifted = applyEditToRanges(tokens, {
      start: 0, removedLength: 1, insertedLength: 3,
    });
    assert.equal(shifted.length, 1);
    assert.equal(shifted[0].start, tokens[0].start + 2);
  });

  it('an edit inside a token destroys only that token', () => {
    const tokens = parseAtomicTokens('@a.ts and @b.ts');
    const after = applyEditToRanges(tokens, {
      start: 2, removedLength: 1, insertedLength: 1,
    });
    assert.equal(after.length, 1);
    assert.equal(after[0].path, 'b.ts');
  });

  it('an edit after a token leaves it untouched', () => {
    const tokens = parseAtomicTokens('@a.ts end');
    const after = applyEditToRanges(tokens, {
      start: 7, removedLength: 3, insertedLength: 5,
    });
    assert.deepEqual(after, tokens);
  });
});

describe('paste placeholders (C-18)', () => {
  it('expand on submit; the literal placeholder never survives', () => {
    const ph = makePastePlaceholder('p1');
    const text = `before ${ph} after`;
    const expanded = expandPastePlaceholders(text, new Map([['p1', 'FULL TEXT']]));
    assert.equal(expanded.text, 'before FULL TEXT after');
    assert.deepEqual(expanded.missing, []);
    assert.ok(!expanded.text.includes('{{paste:'));
  });

  it('missing expansions are reported, never silently shipped', () => {
    const ph = makePastePlaceholder('p2');
    const r = expandPastePlaceholders(`x ${ph}`, new Map());
    assert.deepEqual(r.missing, ['p2']);
    assert.ok(r.text.includes(ph)); // caller must refuse while missing
  });

  it('parse finds paste ranges distinctly from mentions', () => {
    const tokens = parseAtomicTokens('hey @a.ts {{paste:p9}}');
    assert.equal(tokens.length, 2);
    assert.equal(tokens[1].kind, 'paste');
    assert.equal(tokens[1].pasteId, 'p9');
  });
});
