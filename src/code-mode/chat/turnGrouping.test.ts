// Cursor-style activity grouping for the transcript: consecutive
// same-category tools form one quiet line (verb + inline targets);
// a category change starts a new line. See messageListModel.ts.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import {
  activityTargets, activityVerbs, groupToolRuns, isCompletedReply, type ToolChatMessage,
} from './messageListModel.ts';

const tool = (id: string, name: string, target: string, extra: Partial<ToolChatMessage> = {}): ToolChatMessage => ({
  kind: 'tool', id, verb: 'Did', target, name, ...extra,
}) as ToolChatMessage;
const msg = (id: string, kind: 'user' | 'assistant'): ChatMessage =>
  (kind === 'user'
    ? { kind: 'user', id, text: `text ${id}` }
    : { kind: 'assistant', id, text: `text ${id}` }) as ChatMessage;

describe('groupToolRuns (activity lines)', () => {
  it('groups consecutive same-category tools and splits on category change', () => {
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
    assert.deepEqual(items.map((i) => i.kind), ['message', 'activity', 'activity', 'activity', 'message']);
    const read = items[1];
    assert.equal(read.kind, 'activity');
    if (read.kind === 'activity') {
      assert.equal(read.category, 'read');
      assert.equal(read.verb, 'Explored');
      assert.equal(read.verbProgressive, 'Exploring');
      assert.deepEqual(read.targets.map((t) => t.text), ['src/a.ts', 'src/b.ts']);
      assert.equal(read.targets[0].kind, 'file');
      assert.deepEqual(read.indexes, [1, 2, 3]);
    }
    const search = items[2];
    assert.equal(search.kind, 'activity');
    if (search.kind === 'activity') {
      assert.equal(search.verb, 'Searched');
      assert.equal(search.targets[0].kind, 'text');
    }
    const run = items[3];
    assert.equal(run.kind, 'activity');
    if (run.kind === 'activity') {
      assert.equal(run.verb, 'Ran');
      assert.equal(run.targets[0].kind, 'command');
    }
  });

  it('reads a single file as "Read", sums edit stats, and flags live/failed rows', () => {
    const messages: ChatMessage[] = [
      tool('t1', 'read_file', 'risk.py', { verb: 'Read' }) as ChatMessage,
      tool('t2', 'edit_file', 'risk.py', { verb: 'Edited', stat: '+6 -5' }) as ChatMessage,
      tool('t3', 'edit_file', 'engine.py', { verb: 'Edited', stat: '+3', detail: undefined }) as ChatMessage,
      tool('t4', 'shell', 'pytest', { verb: 'Ran', stat: 'running' }) as ChatMessage,
      tool('t5', 'shell', 'pytest -q', { verb: 'Ran', stat: 'error' }) as ChatMessage,
    ];
    const items = groupToolRuns(messages);
    assert.deepEqual(items.map((i) => (i.kind === 'activity' ? i.verb : i.kind)),
      ['Read', 'Edited', 'Ran']);
    const edit = items[1];
    assert.equal(edit.kind, 'activity');
    if (edit.kind === 'activity') {
      assert.equal(edit.statAdd, 9);
      assert.equal(edit.statDel, 5);
      assert.equal(edit.failed, false);
    }
    const run = items[2];
    assert.equal(run.kind, 'activity');
    if (run.kind === 'activity') {
      assert.equal(run.running, true); // host `running` stat on t4
      assert.equal(run.failed, true); // t5 errored
      assert.equal(run.verbProgressive, 'Running');
    }
  });

  it('uses verb fallbacks when the tool name is absent', () => {
    const items = groupToolRuns([
      { kind: 'tool', id: 't1', verb: 'Exploring', target: '3 files' } as ChatMessage,
      { kind: 'tool', id: 't2', verb: 'Ran', target: 'ls' } as ChatMessage,
    ]);
    const first = items[0];
    assert.equal(first.kind, 'activity');
    if (first.kind === 'activity') assert.equal(first.category, 'read');
    const second = items[1];
    assert.equal(second.kind, 'activity');
    if (second.kind === 'activity') assert.equal(second.category, 'command');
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
