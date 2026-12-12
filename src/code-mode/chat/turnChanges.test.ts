// Turn-end artifact ordering: Files Changed card first, then the
// browser/canvas attachment cards (Cursor order at thread bottom).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatMessage } from '../app/data.ts';
import { withTurnChanges } from './turnChanges.ts';

const msg = (m: ChatMessage) => m;

describe('withTurnChanges artifact order', () => {
  it('holds browser artifacts until after the files-changed summary', () => {
    const messages: ChatMessage[] = [
      msg({ kind: 'user', id: 'u1', text: 'build it' }),
      msg({
        kind: 'tool', id: 't1', verb: 'Edited', target: 'a.ts', name: 'edit_file', stat: 'done',
        argsJson: '{"path":"a.ts"}', diff: [{ kind: 'add', text: 'x' }],
      }),
      msg({ kind: 'browser-artifact', id: 'b1', title: 'App', url: 'http://127.0.0.1:8000/' }),
      msg({ kind: 'assistant', id: 'a1', text: 'done' }),
    ];
    const out = withTurnChanges(messages);
    assert.deepEqual(out.map((m) => m.kind),
      ['user', 'tool', 'assistant', 'files-changed', 'browser-artifact']);
  });

  it('flushes held artifacts at the next user turn even without edits', () => {
    const messages: ChatMessage[] = [
      msg({ kind: 'user', id: 'u1', text: 'run it' }),
      msg({ kind: 'canvas-artifact', id: 'c1', title: 'Board', file: 'board.canvas.tsx' }),
      msg({ kind: 'user', id: 'u2', text: 'thanks' }),
    ];
    const out = withTurnChanges(messages);
    assert.deepEqual(out.map((m) => m.kind),
      ['user', 'canvas-artifact', 'user']);
  });
});
