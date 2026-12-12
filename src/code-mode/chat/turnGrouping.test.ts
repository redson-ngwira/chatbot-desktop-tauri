// Cursor-style activity rollup for the transcript: one counted line
// per tool run between assistant segments ("Explored 1 search, ran
// 1 command"), with per-category parts. See messageListModel.ts.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import {
  activityPartLabel, activityTargets, activityVerbs, groupToolRuns, isCompletedReply,
  type ToolChatMessage,
} from './messageListModel.ts';

const tool = (id: string, name: string, target: string, extra: Partial<ToolChatMessage> = {}): ToolChatMessage => ({
  kind: 'tool', id, verb: 'Did', target, name, ...extra,
}) as ToolChatMessage;
const msg = (id: string, kind: 'user' | 'assistant'): ChatMessage =>
  (kind === 'user'
    ? { kind: 'user', id, text: `text ${id}` }
    : { kind: 'assistant', id, text: `text ${id}` }) as ChatMessage;

describe('groupToolRuns (activity rollup)', () => {
  it('folds a mixed run into one item with per-category counted parts', () => {
    const messages: ChatMessage[] = [
      msg('u1', 'user'),
      tool('t1', 'read_file', 'src/a.ts') as ChatMessage,
      tool('t2', 'read_file', 'src/b.ts') as ChatMessage,
      tool('t3', 'read_file', 'src/a.ts') as ChatMessage, // duplicate target
      tool('t4', 'search_files', 'rate-limit') as ChatMessage,
      tool('t5', 'shell', 'cargo test') as ChatMessage,
      tool('t6', 'shell', 'cargo clippy') as ChatMessage,
      msg('a1', 'assistant'),
    ];
    const items = groupToolRuns(messages);
    assert.deepEqual(items.map((i) => i.kind), ['message', 'activity', 'message']);
    const run = items[1];
    assert.equal(run.kind, 'activity');
    if (run.kind === 'activity') {
      assert.deepEqual(run.indexes, [1, 2, 3, 4, 5, 6]);
      assert.deepEqual(run.parts.map((p) => p.category), ['read', 'search', 'command']);
      assert.equal(activityPartLabel(run.parts[0], false, true), 'Explored 2 files');
      // Search folds into "explored N search" inside a mixed rollup.
      assert.equal(activityPartLabel(run.parts[1], false, false), 'explored 1 search');
      assert.equal(activityPartLabel(run.parts[2], false, false), 'ran 2 commands');
      assert.deepEqual(run.targets.map((t) => t.text),
        ['src/a.ts', 'src/b.ts', 'rate-limit', 'cargo test', 'cargo clippy']);
    }
  });

  it('names a single read/edit, counts multi-file edits, sums stats, flags live/failed', () => {
    const messages: ChatMessage[] = [
      tool('t1', 'read_file', 'risk.py', { verb: 'Read' }) as ChatMessage,
      tool('t2', 'edit_file', 'risk.py', { verb: 'Edited', stat: '+6 -5' }) as ChatMessage,
      tool('t3', 'edit_file', 'engine.py', { verb: 'Edited', stat: '+3', detail: undefined }) as ChatMessage,
      tool('t4', 'shell', 'pytest', { verb: 'Ran', stat: 'running' }) as ChatMessage,
      tool('t5', 'shell', 'pytest -q', { verb: 'Ran', stat: 'error' }) as ChatMessage,
    ];
    const items = groupToolRuns(messages);
    assert.equal(items.length, 1);
    const run = items[0];
    assert.equal(run.kind, 'activity');
    if (run.kind === 'activity') {
      assert.equal(activityPartLabel(run.parts[0], false, true), 'Read risk.py');
      assert.equal(activityPartLabel(run.parts[1], false, false), 'edited 2 files');
      assert.equal(activityPartLabel(run.parts[2], false, false), 'ran 2 commands');
      assert.equal(run.statAdd, 9);
      assert.equal(run.statDel, 5);
      assert.equal(run.parts[1].statAdd, 9);
      assert.equal(run.running, true); // host `running` stat on t4
      assert.equal(run.failed, true); // t5 errored
      // Live clause names the running (last) tool specifically.
      assert.equal(activityPartLabel(run.parts[2], true, false), 'running pytest -q');
    }
  });

  it('standalone shapes: searched-files pattern, single command, edits from diff counts', () => {
    const search = groupToolRuns([
      tool('t1', 'search_files', '**/*.ts in sdk') as ChatMessage,
    ])[0];
    assert.equal(search.kind, 'activity');
    if (search.kind === 'activity') {
      assert.equal(activityPartLabel(search.parts[0], false, true), 'Searched files **/*.ts in sdk');
    }
    const command = groupToolRuns([
      tool('t1', 'shell', 'Inspect workspace contents') as ChatMessage,
    ])[0];
    assert.equal(command.kind, 'activity');
    if (command.kind === 'activity') {
      assert.equal(activityPartLabel(command.parts[0], true, true), 'Running Inspect workspace contents');
      assert.equal(activityPartLabel(command.parts[0], false, true), 'Ran Inspect workspace contents');
    }
    // No numeric stat: the preview diff count feeds the header total.
    const edited = groupToolRuns([
      tool('t1', 'edit_file', 'a.py', {
        verb: 'Edited',
        diff: [
          { kind: 'add', text: 'x' }, { kind: 'add', text: 'y' }, { kind: 'del', text: 'z' },
        ] as ToolChatMessage['diff'],
      }) as ChatMessage,
    ])[0];
    assert.equal(edited.kind, 'activity');
    if (edited.kind === 'activity') {
      assert.equal(edited.statAdd, 2);
      assert.equal(edited.statDel, 1);
    }
  });

  it('uses verb fallbacks when the tool name is absent', () => {
    const items = groupToolRuns([
      { kind: 'tool', id: 't1', verb: 'Exploring', target: '3 files' } as ChatMessage,
      { kind: 'tool', id: 't2', verb: 'Ran', target: 'ls' } as ChatMessage,
    ]);
    assert.equal(items.length, 1);
    const run = items[0];
    assert.equal(run.kind, 'activity');
    if (run.kind === 'activity') {
      assert.deepEqual(run.parts.map((p) => p.category), ['read', 'command']);
    }
  });

  it('keeps non-tool messages as plain items in order', () => {
    const items = groupToolRuns([msg('u1', 'user'), msg('a1', 'assistant')]);
    assert.deepEqual(items.map((i) => i.kind), ['message', 'message']);
  });
});

describe('isCompletedReply (feedback-row placement)', () => {
  it('segments followed by tools then more assistant text are not completed', () => {
    const messages: ChatMessage[] = [
      msg('u1', 'user'),
      msg('a1', 'assistant'),
      tool('t1', 'read_file', 'a.ts') as ChatMessage,
      msg('a2', 'assistant'),
      msg('u2', 'user'),
      msg('a3', 'assistant'),
    ];
    assert.equal(isCompletedReply(messages, 1), false);
    assert.equal(isCompletedReply(messages, 3), true);
    assert.equal(isCompletedReply(messages, 5), true);
    assert.equal(isCompletedReply(messages, 2), false);
  });

  it('a root listing target displays as workspace root but opens "."', () => {
    const targets = activityTargets('read', [tool('1', 'list_files', '.')]);
    assert.deepEqual(targets.map((t) => [t.text, t.path]), [['workspace root', '.']]);
  });
});

describe('activityVerbs', () => {
  it('flips tense by count for reads and names listings', () => {
    const one = [tool('1', 'read_file', 'a.ts')];
    assert.deepEqual(activityVerbs('read', one, 1), { verb: 'Read', verbProgressive: 'Reading' });
    const listed = [tool('1', 'list_files', 'src')];
    assert.deepEqual(activityVerbs('read', listed, 1), { verb: 'Listed', verbProgressive: 'Listing' });
  });
});
