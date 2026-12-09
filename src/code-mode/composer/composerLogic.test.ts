import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_QUEUED_MESSAGES,
  MODE_PLACEHOLDERS,
  augmentSendText,
  contextChipLabel,
  cycleMode,
  detectTrigger,
  filterModels,
  hostQueuedMessages,
  insertTokenAtCaret,
  queuedMessageTexts,
  resolveSendButton,
  resolveSendKey,
  sendableAttachmentIds,
  updateAttachment,
  withAttachment,
  withContextChip,
  withQueuedMessage,
  withQueuedText,
  withoutAttachment,
  withoutContextChip,
  withoutQueuedMessage,
} from './composerLogic.ts';

describe('detectTrigger', () => {
  it('detects an unfinished @mention at the caret', () => {
    assert.deepEqual(detectTrigger('fix @lov', 8), { kind: 'mention', start: 4, query: 'lov' });
  });
  it('detects a /command at value start', () => {
    assert.deepEqual(detectTrigger('/rev', 4), { kind: 'slash', start: 0, query: 'rev' });
  });
  it('does not trigger mid-word or after whitespace', () => {
    assert.equal(detectTrigger('mail me@home', 12), null);
    assert.equal(detectTrigger('hello world', 11), null);
    assert.equal(detectTrigger('', 0), null);
  });
});

describe('insertTokenAtCaret', () => {
  it('replaces the @ trigger token and lands caret after the trailing space', () => {
    const next = insertTokenAtCaret('fix @lov now', 8, '@love.html');
    assert.equal(next.value, 'fix @love.html  now');
    assert.equal(next.caret, 4 + '@love.html '.length);
  });
  it('inserts at caret when no trigger is active (attach button / dictation)', () => {
    const next = insertTokenAtCaret('hello ', 6, '@racing.html');
    assert.equal(next.value, 'hello @racing.html ');
    assert.equal(next.caret, 6 + '@racing.html '.length);
  });
  it('inserts /command tokens', () => {
    const next = insertTokenAtCaret('/rev', 4, '/review changes');
    assert.equal(next.value, '/review changes ');
  });
});

describe('filterModels', () => {
  const models = [
    { id: 'a', name: 'GPT-5.5', fact: 'Medium' },
    { id: 'b', name: 'Claude Fable 5.2', fact: 'High' },
    { id: 'c', name: 'auto/best-free' },
  ];
  it('returns all models for an empty query', () => {
    assert.equal(filterModels(models, '').length, 3);
  });
  it('matches name and fact case-insensitively', () => {
    assert.deepEqual(filterModels(models, 'claude').map((m) => m.id), ['b']);
    assert.deepEqual(filterModels(models, 'HIGH').map((m) => m.id), ['b']);
    assert.deepEqual(filterModels(models, 'auto').map((m) => m.id), ['c']);
  });
  it('returns nothing when nothing matches', () => {
    assert.deepEqual(filterModels(models, 'zzz'), []);
  });
});

describe('cycleMode (Shift+Tab rotation)', () => {
  it('rotates code -> ask -> plan -> debug -> multitask -> code', () => {
    assert.equal(cycleMode('code'), 'ask');
    assert.equal(cycleMode('ask'), 'plan');
    assert.equal(cycleMode('plan'), 'debug');
    assert.equal(cycleMode('debug'), 'multitask');
    assert.equal(cycleMode('multitask'), 'code');
  });
  it('supports reverse rotation', () => {
    assert.equal(cycleMode('code', -1), 'multitask');
  });
  it('carries per-mode placeholders, reserving rotating tips for code', () => {
    assert.equal(MODE_PLACEHOLDERS.code, null);
    assert.equal(MODE_PLACEHOLDERS.debug, 'Debug issues');
    assert.equal(MODE_PLACEHOLDERS.multitask, 'Coordinate tasks');
    assert.equal(MODE_PLACEHOLDERS.ask, 'Ask questions');
    assert.equal(MODE_PLACEHOLDERS.plan, 'Plan changes');
  });
});

describe('resolveSendKey (queue vs steer while running)', () => {
  it('Enter sends when idle, Cmd/Ctrl+Enter force-sends', () => {
    assert.equal(resolveSendKey({ key: 'Enter', isSending: false, hasText: true }), 'send');
    assert.equal(
      resolveSendKey({ key: 'Enter', isSending: false, metaKey: true, hasText: true }),
      'force-send',
    );
  });
  it('while running Enter queues/steers and Cmd/Ctrl+Enter interrupts', () => {
    assert.equal(resolveSendKey({ key: 'Enter', isSending: true, hasText: true }), 'queue-or-steer');
    assert.equal(
      resolveSendKey({ key: 'Enter', isSending: true, ctrlKey: true, hasText: true }),
      'force-send',
    );
  });
  it('Shift+Enter is a newline; empty text and other keys do nothing', () => {
    assert.equal(
      resolveSendKey({ key: 'Enter', isSending: false, shiftKey: true, hasText: true }),
      'newline',
    );
    assert.equal(resolveSendKey({ key: 'Enter', isSending: false, hasText: false }), 'none');
    assert.equal(resolveSendKey({ key: 'a', isSending: false, hasText: true }), 'none');
  });
});

describe('resolveSendButton (send -> stop state machine)', () => {
  it('empty + idle = none, text = send, sending + empty = stop', () => {
    assert.equal(resolveSendButton({ isSending: false, hasText: false }), 'none');
    assert.equal(resolveSendButton({ isSending: false, hasText: true }), 'send');
    assert.equal(resolveSendButton({ isSending: true, hasText: false }), 'stop');
    assert.equal(resolveSendButton({ isSending: true, hasText: true }), 'send');
  });
});

describe('context chips (editor selection references)', () => {
  const chip = { id: 'risk.py-127-130', file: 'risk.py', startLine: 127, endLine: 130 };

  it('labels ranges Lx-y and single lines Lx', () => {
    assert.equal(contextChipLabel(chip), 'risk.py L127-130');
    assert.equal(
      contextChipLabel({ id: 'a-5-5', file: 'a.py', startLine: 5, endLine: 5 }),
      'a.py L5',
    );
  });

  it('append dedupes by id; removal filters by id', () => {
    const once = withContextChip([], chip);
    assert.equal(withContextChip(once, chip).length, 1);
    assert.equal(withContextChip(once, { ...chip, id: 'risk.py-141-147' }).length, 2);
    assert.deepEqual(withoutContextChip(once, chip.id), []);
    assert.equal(withoutContextChip(once, 'missing').length, 1);
  });
});

describe('attachment chips (upload staging)', () => {
  it('tracks uploading -> done with the upload id; only done chips are sendable', () => {
    const staged = withAttachment([], { id: 'a1', name: 'notes.md', status: 'uploading' });
    assert.equal(withAttachment(staged, { id: 'a1', name: 'dup', status: 'done' }).length, 1);
    assert.deepEqual(sendableAttachmentIds(staged), []);
    const done = updateAttachment(staged, 'a1', { status: 'done', uploadId: 'u-9' });
    assert.deepEqual(sendableAttachmentIds(done), ['u-9']);
    const mixed = withAttachment(done, { id: 'a2', name: 'bad.png', status: 'error', error: 'boom' });
    assert.deepEqual(sendableAttachmentIds(mixed), ['u-9']);
    assert.equal(updateAttachment(mixed, 'missing', { status: 'done' }).length, 2);
    assert.deepEqual(withoutAttachment(mixed, 'a1').map((c) => c.id), ['a2']);
  });
});

describe('follow-up queue (append/remove/cap)', () => {
  it('cap mirrors the host queue cap (16)', () => {
    assert.equal(MAX_QUEUED_MESSAGES, 16);
  });
  it('append trims text, keeps FIFO order, and rejects blank text by identity', () => {
    const one = withQueuedText([], '  first  ', 'q1');
    assert.deepEqual(one, [{ id: 'q1', text: 'first' }]);
    const two = withQueuedMessage(one, { id: 'q2', text: 'second' });
    assert.deepEqual(queuedMessageTexts(two), ['first', 'second']);
    assert.equal(withQueuedText(two, '   ', 'q3'), two); // blank: same reference (refusal)
    assert.equal(withQueuedMessage(two, { id: 'q1', text: 'dup id' }), two); // dup id: same reference
    assert.deepEqual(queuedMessageTexts(one), ['first']); // source untouched (pure)
  });
  it('append past the cap is a no-op returning the same list', () => {
    let list: { id: string; text: string }[] = [];
    for (let i = 0; i < MAX_QUEUED_MESSAGES; i += 1) list = withQueuedText(list, `m${i}`, `q${i}`);
    assert.equal(list.length, MAX_QUEUED_MESSAGES);
    assert.equal(withQueuedText(list, 'one too many', 'q-over'), list);
  });
  it('remove filters by id and leaves unknown ids intact', () => {
    const list = withQueuedText(withQueuedText([], 'a', 'q1'), 'b', 'q2');
    assert.deepEqual(withoutQueuedMessage(list, 'q1'), [{ id: 'q2', text: 'b' }]);
    assert.deepEqual(withoutQueuedMessage(list, 'missing'), list);
  });
  it('host string lists map to per-index display items, dropping blanks and capping', () => {
    assert.deepEqual(hostQueuedMessages([' one ', '', 'two']), [
      { id: 'host-0', text: ' one ' },
      { id: 'host-2', text: 'two' },
    ]);
    const many = hostQueuedMessages(Array.from({ length: 20 }, (_, i) => `m${i}`));
    assert.equal(many.length, MAX_QUEUED_MESSAGES);
    assert.deepEqual(queuedMessageTexts(hostQueuedMessages(['x'])), ['x']);
  });
});

describe('augmentSendText', () => {
  it('leaves plain code-mode sends untouched', () => {
    assert.equal(augmentSendText('fix the bug', { mode: 'code' }), 'fix the bug');
  });
  it('serialises mode, file references and done attachments into the prompt', () => {
    const text = augmentSendText('  explain this  ', {
      mode: 'ask',
      chips: [
        { id: 'a', file: 'risk.py', startLine: 12, endLine: 12 },
        { id: 'b', file: 'engine.py', startLine: 3, endLine: 9 },
      ],
      attachments: [{ name: 'spec.pdf', status: 'done', uploadId: 'up-7' }],
    });
    assert.equal(text, 'explain this\n\n[mode: ask]\n@risk.py L12\n@engine.py L3-9\nattachment: spec.pdf (up-7)');
  });
  it('omits in-flight uploads and marks failed ones', () => {
    const text = augmentSendText('go', {
      mode: 'code',
      attachments: [
        { name: 'a.png', status: 'uploading' },
        { name: 'b.png', status: 'error' },
      ],
    });
    assert.equal(text, 'go\n\nattachment: b.png (upload failed: omitted)');
  });
});
