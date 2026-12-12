// Consecutive tool-row grouping for the transcript (Cursor-style
// collapsed activity runs).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import { groupToolRuns, summarizeToolRun, type ToolChatMessage } from './messageListModel.ts';

const tool = (id: string, name: string, target: string): ToolChatMessage => ({
  kind: 'tool', id, verb: 'Did', target, name,
});
const msg = (id: string, kind: 'user' | 'assistant'): ChatMessage =>
  (kind === 'user'
    ? { kind: 'user', id, text: `text ${id}` }
    : { kind: 'assistant', id, text: `text ${id}` }) as ChatMessage;

describe('groupToolRuns', () => {
  it('collapses runs of >=3 tools and keeps short runs inline', () => {
    const messages: ChatMessage[] = [
      msg('u1', 'user'),
      tool('t1', 'read_file', 'src/a.ts') as ChatMessage,
      tool('t2', 'read_file', 'src/b.ts') as ChatMessage,
      msg('a1', 'assistant'),
      tool('t3', 'read_file', 'src/c.ts') as ChatMessage,
      tool('t4', 'search_files', 'src') as ChatMessage,
      tool('t5', 'search_files', 'lib') as ChatMessage,
      tool('t6', 'shell', 'ls') as ChatMessage,
      msg('a2', 'assistant'),
    ];
    const items = groupToolRuns(messages);
    assert.deepEqual(items.map((i) => i.kind),
      ['message', 'message', 'message', 'message', 'tool-group', 'message']);
    const group = items[4];
    assert.equal(group.kind, 'tool-group');
    if (group.kind === 'tool-group') {
      assert.deepEqual(group.indexes, [4, 5, 6, 7]);
      assert.match(group.label, /Explored 1 file/);
      assert.match(group.label, /ran 2 searches/);
      assert.match(group.label, /ran 1 command/);
    }
  });

  it('summarizes by distinct edited targets and falls back to a count', () => {
    assert.equal(
      summarizeToolRun([tool('1', 'edit_file', 'a.ts'), tool('2', 'edit_file', 'a.ts'), tool('3', 'write_file', 'b.ts')]),
      'Edited 2 files');
    assert.equal(summarizeToolRun([tool('1', 'mystery_tool', 'x')]), '1 tool call');
  });
});
