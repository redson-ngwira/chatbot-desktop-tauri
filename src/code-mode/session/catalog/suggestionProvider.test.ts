// Suggestion provider fixtures (S2-18, C-52): per-source tables,
// empty-source honesty (explicit empty, never fabricated), determinism,
// and Tab/Right accept semantics data. Local sources only — no model.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDefaultCommandRegistry } from '../loop/policy/commandRegistry.ts';
import { buildPromptIndex } from '../record/promptIndex.ts';
import type { TaskRecord } from '../record/schema.ts';
import {
  createSuggestionProvider, defaultSuggestionProvider, ghostAcceptanceForKey,
  SUGGESTION_ACCEPT_KEYS, SUGGESTION_CLEAR_KEYS, suggestNextPrompt,
} from './suggestionProvider.ts';

function tasks(): TaskRecord[] {
  return [
    {
      id: 'a',
      turns: [
        { role: 'user', content: 'older prompt', id: 'a1', startedAtMs: 100 },
        { role: 'user', content: 'latest in a', id: 'a2', startedAtMs: 300 },
      ],
    },
    { id: 'b', turns: [{ role: 'user', content: 'latest pooled', id: 'b1', startedAtMs: 400 }] },
  ];
}
const index = buildPromptIndex(tasks());
const commands = createDefaultCommandRegistry().list();

describe('ghost provider over session-owned data (S2-18)', () => {
  it('empty buffer: own-task recent prompt wins, reason names the source', () => {
    const got = suggestNextPrompt({ buffer: '', taskId: 'a', promptIndex: index, commands });
    assert.deepEqual(got, {
      status: 'suggestion',
      suggestion: { text: 'latest in a', source: 'prompt-index', reason: 'recent-prompt:a', kind: 'prompt' },
    });
  });

  it('empty buffer without task scope falls back to pooled recent', () => {
    const got = suggestNextPrompt({ buffer: '', promptIndex: index });
    assert.equal(got.status, 'suggestion');
    if (got.status !== 'suggestion') return;
    assert.equal(got.suggestion.text, 'latest pooled');
    assert.equal(got.suggestion.reason, 'pooled-recent-prompt:b');
    // Unknown task id also falls back pooled (labelled, never silent).
    const unknown = suggestNextPrompt({ buffer: '', taskId: 'zzz', promptIndex: index });
    assert.equal(unknown.status, 'suggestion');
    if (unknown.status === 'suggestion') assert.equal(unknown.suggestion.reason, 'pooled-recent-prompt:b');
  });

  it('deterministic: identical input yields identical result every call', () => {
    const input = { buffer: '', taskId: 'a', promptIndex: index, commands };
    assert.deepEqual(suggestNextPrompt(input), suggestNextPrompt(input));
    assert.deepEqual(defaultSuggestionProvider(input), suggestNextPrompt(input));
  });

  it('slash start: first registered command token from the registry', () => {
    const got = suggestNextPrompt({ buffer: '/', promptIndex: index, commands });
    assert.deepEqual(got, {
      status: 'suggestion',
      suggestion: { text: '/compact', source: 'command-registry', reason: 'first-registered-command:compact', kind: 'command' },
    });
    assert.deepEqual(
      suggestNextPrompt({ buffer: '/', commands: [] }),
      { status: 'empty', reason: 'no-registered-commands' },
    );
  });

  it('non-empty buffer is honest empty (typing replaces the ghost)', () => {
    assert.deepEqual(
      suggestNextPrompt({ buffer: 'partial', promptIndex: index }),
      { status: 'empty', reason: 'buffer-not-empty' },
    );
  });

  it('empty-scope honesty: no fabricated completion, reasons stay distinct', () => {
    assert.deepEqual(
      suggestNextPrompt({ buffer: '' }),
      { status: 'empty', reason: 'no-suggestion-source-data' },
    );
    assert.deepEqual(
      suggestNextPrompt({ buffer: '', promptIndex: null }),
      { status: 'empty', reason: 'no-suggestion-source-data' },
    );
    assert.deepEqual(
      suggestNextPrompt({ buffer: '', promptIndex: buildPromptIndex([]) }),
      { status: 'empty', reason: 'no-prior-prompts' },
    );
    // Instruction enables alone never fabricate prompt text.
    assert.deepEqual(
      suggestNextPrompt({ buffer: '', instructionEnables: { 'AGENTS.md': { enabled: true } } }),
      { status: 'empty', reason: 'no-suggestion-source-data' },
    );
  });

  it('createSuggestionProvider closes over data; call input wins', async () => {
    const provider = createSuggestionProvider({ promptIndex: index, commands, taskId: 'a' });
    const got = await provider({ buffer: '' });
    assert.equal(got.status, 'suggestion');
    if (got.status === 'suggestion') assert.equal(got.suggestion.text, 'latest in a');
    const overridden = await provider({ buffer: '', promptIndex: buildPromptIndex([]) });
    assert.deepEqual(overridden, { status: 'empty', reason: 'no-prior-prompts' });
  });
});

describe('accept semantics data (C-52)', () => {
  it('Tab/Right accept, Escape clears, Enter and typing never accept', () => {
    assert.equal(ghostAcceptanceForKey('Tab'), 'accept');
    assert.equal(ghostAcceptanceForKey('ArrowRight'), 'accept');
    assert.equal(ghostAcceptanceForKey('Escape'), 'clear');
    assert.equal(ghostAcceptanceForKey('Enter'), 'ignore');
    assert.equal(ghostAcceptanceForKey('a'), 'ignore');
    assert.deepEqual([...SUGGESTION_ACCEPT_KEYS], ['Tab', 'ArrowRight']);
    assert.deepEqual([...SUGGESTION_CLEAR_KEYS], ['Escape']);
  });
});
