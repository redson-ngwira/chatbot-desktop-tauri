// Pure composition-wiring decisions (CodeModeRoot assembly): tab
// definitions, host-theme resolution (the dark-under-light bug),
// approval/attachment mapping, reveal routing, and the task →
// evidence/context derivations. DOM/React-free by construction.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_CONTEXT_PANE_ID, EMPTY_REVEAL_STATE, INSPECTOR_TABS,
  contextUsageFromTask, decisionRequestFromPending, draftAttachmentsFromTray,
  evidenceFromTask, resolveCodeTheme, revealForPath, revealForSearchMatch,
  toolCallCount, turnAttachmentsFromTray,
} from './compositionModel.ts';
import type { TaskRecord } from '../session/record/schema.ts';

describe('inspector tab definitions', () => {
  it('maps strip order to the real pane ids', () => {
    assert.deepEqual(INSPECTOR_TABS.map((t) => t.id), ['files', 'review', 'search', 'verification']);
    assert.deepEqual(INSPECTOR_TABS.map((t) => t.label), ['Files', 'Review', 'Search', 'Verification']);
  });
  it('context section default pane is a real tab', () => {
    assert.ok(INSPECTOR_TABS.some((t) => t.id === DEFAULT_CONTEXT_PANE_ID));
  });
});

describe('resolveCodeTheme (host signal wins over OS media query)', () => {
  it('explicit prop wins over host and media', () => {
    assert.equal(resolveCodeTheme({ explicit: 'dark', hostTheme: 'light', prefersDark: false }), 'dark');
    assert.equal(resolveCodeTheme({ explicit: 'light', hostTheme: 'dark', prefersDark: true }), 'light');
  });
  it('host-resolved light beats a dark OS (the screenshot bug)', () => {
    assert.equal(resolveCodeTheme({ hostTheme: 'light', prefersDark: true }), 'light');
    assert.equal(resolveCodeTheme({ hostTheme: 'dark', prefersDark: false }), 'dark');
  });
  it('falls back to media, then light, when host published nothing', () => {
    assert.equal(resolveCodeTheme({ prefersDark: true }), 'dark');
    assert.equal(resolveCodeTheme({ prefersDark: false }), 'light');
    assert.equal(resolveCodeTheme({ hostTheme: 'system', prefersDark: true }), 'dark');
    assert.equal(resolveCodeTheme({}), 'light');
    assert.equal(resolveCodeTheme({ explicit: null, hostTheme: null, prefersDark: false }), 'light');
  });
});

describe('decisionRequestFromPending', () => {
  it('absent/empty pending maps to null', () => {
    assert.equal(decisionRequestFromPending(null), null);
    assert.equal(decisionRequestFromPending(undefined), null);
    assert.equal(decisionRequestFromPending({ callId: '', directory: '/w' }), null);
  });
  it('persisted facts map with honest defaults; recovered flagged', () => {
    const bare = decisionRequestFromPending({ callId: 'c1', directory: '/w' });
    assert.deepEqual(bare, {
      callId: 'c1', tool: 'tool', kind: 'read', prompt: 'Approval needed', detail: '',
    });
    const full = decisionRequestFromPending({
      callId: 'c2', directory: '/w', tool: 'stage_document', kind: 'edit',
      prompt: 'Stage?', detail: 'detail',
    }, true);
    assert.equal(full?.tool, 'stage_document');
    assert.equal(full?.kind, 'edit');
    assert.equal(full?.recovered, true);
  });
});

describe('attachment mapping', () => {
  it('upload-id refs map to turn attachments in order', () => {
    const mapped = turnAttachmentsFromTray([
      { id: 'a', label: 'one.png', uploadId: 'up-1', mime: 'image/png' },
      { id: 'b', label: 'two.txt', uploadId: 'up-2' },
    ]);
    assert.deepEqual(mapped, {
      ok: true,
      attachments: [
        { uploadId: 'up-1', mime: 'image/png' },
        { uploadId: 'up-2', mime: 'application/octet-stream' },
      ],
    });
  });
  it('missing/blob upload refs refuse the send by label (no silent strip)', () => {
    const missing = turnAttachmentsFromTray([{ id: 'a', label: 'clip.mp4' }]);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.ok(/clip\.mp4/.test(missing.message));
    const blob = turnAttachmentsFromTray([{ id: 'a', label: 'pic', uploadId: 'blob:x' }]);
    assert.equal(blob.ok, false);
  });
  it('draft persistence keeps only upload-id refs', () => {
    assert.deepEqual(draftAttachmentsFromTray([
      { id: 'a', label: 'one.png', uploadId: 'up-1', mime: 'image/png' },
      { id: 'b', label: 'local-only' },
      { id: 'c', label: 'blob', uploadId: 'blob:y' },
    ]), [{ uploadId: 'up-1', mime: 'image/png', name: 'one.png' }]);
    assert.equal(draftAttachmentsFromTray([{ id: 'b', label: 'x' }]), undefined);
  });
});

describe('reveal routing', () => {
  it('nonces increment per request; same path can re-fire', () => {
    const s1 = revealForPath(EMPTY_REVEAL_STATE, 'src/a.ts');
    assert.equal(s1.reveal?.path, 'src/a.ts');
    assert.equal(s1.reveal?.nonce, 1);
    const s2 = revealForPath(s1, 'src/a.ts', { line: 9 });
    assert.equal(s2.reveal?.nonce, 2);
    assert.equal(s2.reveal?.line, 9);
  });
  it('empty path is a no-op (same state)', () => {
    assert.equal(revealForPath(EMPTY_REVEAL_STATE, ''), EMPTY_REVEAL_STATE);
  });
  it('search matches reveal permanently at the hit line', () => {
    const s = revealForSearchMatch(EMPTY_REVEAL_STATE, { path: 'src/b.ts', line: 42 });
    assert.equal(s.reveal?.path, 'src/b.ts');
    assert.equal(s.reveal?.line, 42);
    assert.equal(s.reveal?.preview, false);
  });
});

function taskWithCalls(): TaskRecord {
  return {
    id: 't1',
    turns: [
      { role: 'user', content: 'fix it' },
      {
        role: 'assistant', content: '',
        calls: [
          { id: 'c1', name: 'read_file', arguments: '{"path":"src/a.ts"}' },
          { id: 'c2', name: 'run_project_command', arguments: '{"program":"npm","args":["test"]}' },
        ],
      },
      { role: 'tool', toolId: 'c1', content: 'file body', startedAtMs: 10, finishedAtMs: 20 },
      { role: 'tool', toolId: 'c2', content: 'boom', failed: true, startedAtMs: 30, finishedAtMs: 40 },
    ],
  };
}

describe('evidenceFromTask', () => {
  it('pairs tool results with their calls; path extracted from args', () => {
    const rows = evidenceFromTask(taskWithCalls());
    assert.equal(rows.length, 2);
    const read = rows.find((r) => r.id === 'c1');
    assert.equal(read?.path, 'src/a.ts');
    assert.ok(/read_file/.test(read?.command ?? ''));
    assert.equal(read?.output, 'file body');
    const run = rows.find((r) => r.id === 'c2');
    assert.equal(run?.state, 'failed');
    assert.equal(run?.path, undefined);
  });
  it('open calls become running rows; null task is empty', () => {
    const task = taskWithCalls();
    task.turns = task.turns.slice(0, 2);
    const rows = evidenceFromTask(task);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => r.running === true));
    assert.deepEqual(evidenceFromTask(null), []);
    assert.deepEqual(evidenceFromTask(undefined), []);
  });
});

describe('contextUsageFromTask / toolCallCount', () => {
  it('only the exact window rides; no token count is invented', () => {
    assert.deepEqual(contextUsageFromTask(null), {});
    assert.deepEqual(contextUsageFromTask({ id: 't', turns: [] }), {});
    const withSnap = contextUsageFromTask({
      id: 't', turns: [],
      headerSnapshot: {
        effectiveModelId: 'm1', contextWindow: 200_000, promptVersionDigest: 'd',
        wireBytes: 10, promptBytes: 10, maxEntries: 10, capturedAtMs: 1,
      },
    });
    assert.deepEqual(withSnap, { exactWindowTokens: 200_000 });
  });
  it('counts tool calls across turns', () => {
    assert.equal(toolCallCount(taskWithCalls()), 2);
    assert.equal(toolCallCount(null), 0);
  });
});
