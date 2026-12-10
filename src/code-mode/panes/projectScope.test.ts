// Project-scope helper wiring: cached cwd scope (injectable invoke),
// file-entry -> row mapping, editor line mapping, and change mapping
// (create/edit/delete full-content pairs -> pane hunk lines).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AGENT_PANE_ACCOUNT, changesToFiles, filterFileRows, loadProjectChanges,
  loadProjectChangesPayload, loadProjectFileLines, loadProjectFiles, mapFileEntries,
  recordForPath, resetProjectRootCache, resolveProjectRoot, textToEditorLines,
} from './projectScope.ts';
import { acceptAllChanges, rejectAllChanges } from './changeActions.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import type { RecordView } from '../bridge/shapes/proposal.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], failFirstCwd = false, failReviewId = ''): BridgeInvoke {
  let cwdCalls = 0;
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'agent_current_dir':
        cwdCalls += 1;
        if (failFirstCwd && cwdCalls === 1) throw new Error('cwd unavailable');
        return '/tmp/proj' as T;
      case 'code_list_files':
        return [
          { path: 'src/risk.py', kind: 'file', sizeBytes: 10 },
          { path: 'pytest.ini', kind: 'file' },
          { path: 'README.md', kind: 'file', sizeBytes: 5 },
          { path: 'notes.txt', kind: 'file' },
          { path: 'src', kind: 'directory' },
        ] as T;
      case 'code_read_file':
        return { path: args?.path, text: 'one\ntwo\n', sizeBytes: 8 } as T;
      case 'code_changes':
        return {
          changes: [
            { path: 'new.py', before: null, after: 'a\nb\n' },
            { path: 'src/risk.py', before: 'keep\nold\n', after: 'keep\nnew\n' },
            { path: 'gone.py', before: 'x\n', after: null },
          ],
          records: [
            { id: 'e-new', path: 'new.py', kind: 'create', phase: 'proposed', revision: 0, before: null, after: 'a\nb\n' },
            { id: 'e-old', path: 'src/risk.py', kind: 'edit', phase: 'applied', revision: 1, before: 'keep\n', after: 'keep\nold\n' },
            { id: 'e-risk', path: 'src/risk.py', kind: 'edit', phase: 'proposed', revision: 2, before: 'keep\nold\n', after: 'keep\nnew\n' },
          ],
          verdicts: [],
        } as T;
      case 'code_review':
      case 'code_undo':
      case 'code_forget_edit': {
        if (command === 'code_review' && args?.id === failReviewId) {
          throw new Error(`review failed for ${String(args.id)}`);
        }
        return {
          id: args?.id, path: 'src/risk.py', kind: 'edit',
          phase: command === 'code_review' ? 'applied' : 'proposed',
          revision: args?.revision, before: null, after: null,
        } as T;
      }
      default:
        return {} as T;
    }
  };
}

describe('project scope (cached cwd)', () => {
  it('resolves the cwd once and caches it across invokes', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls);
    assert.equal(await resolveProjectRoot(invoke), '/tmp/proj');
    assert.equal(await resolveProjectRoot(invoke), '/tmp/proj');
    assert.equal(calls.filter((c) => c.command === 'agent_current_dir').length, 1);
  });

  it('does not cache a failed cwd lookup (next resolve retries)', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls, true);
    let message = '';
    try {
      await resolveProjectRoot(invoke);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'cwd unavailable');
    assert.equal(await resolveProjectRoot(invoke), '/tmp/proj');
    assert.equal(calls.filter((c) => c.command === 'agent_current_dir').length, 2);
  });
});

describe('file entry mapping', () => {
  it('maps entries to rows (folder from path, glyph by extension, dirs skipped)', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const rows = await loadProjectFiles(fakeInvoke(calls));
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'code_list_files']);
    assert.equal(calls[1]?.args?.root, '/tmp/proj');
    assert.deepEqual(rows, [
      { path: 'src/risk.py', name: 'risk.py', folder: 'src', kind: 'py', sizeBytes: 10 },
      { path: 'pytest.ini', name: 'pytest.ini', kind: 'ini' },
      { path: 'README.md', name: 'README.md', kind: 'md', sizeBytes: 5 },
      { path: 'notes.txt', name: 'notes.txt', kind: 'md' },
    ]);
  });

  it('filters rows by name, folder, or path (case-insensitive)', () => {
    const rows = mapFileEntries([
      { path: 'src/risk.py', kind: 'file' },
      { path: 'tests/test_risk.py', kind: 'file' },
      { path: 'README.md', kind: 'file' },
    ]);
    assert.deepEqual(filterFileRows(rows, 'risk').map((r) => r.path), ['src/risk.py', 'tests/test_risk.py']);
    assert.deepEqual(filterFileRows(rows, 'TESTS').map((r) => r.path), ['tests/test_risk.py']);
    assert.deepEqual(filterFileRows(rows, '').map((r) => r.path), [
      'src/risk.py', 'tests/test_risk.py', 'README.md',
    ]);
    assert.deepEqual(filterFileRows(rows, 'nope'), []);
  });
});

describe('editor line mapping', () => {
  it('splits text into numbered ctx lines, honouring trailing newline and empties', () => {
    assert.deepEqual(textToEditorLines('one\ntwo\n'), [
      { no: 1, kind: 'ctx', sign: '', toks: [{ text: 'one' }] },
      { no: 2, kind: 'ctx', sign: '', toks: [{ text: 'two' }] },
    ]);
    assert.deepEqual(textToEditorLines(''), [
      { no: 1, kind: 'ctx', sign: '', toks: [] },
    ]);
    assert.deepEqual(textToEditorLines('a\n\nb').map((l) => l.toks[0]?.text ?? ''), ['a', '', 'b']);
  });

  it('loads lines via code_read_file under the cached root', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const lines = await loadProjectFileLines('src/risk.py', fakeInvoke(calls));
    assert.deepEqual(calls[1], { command: 'code_read_file', args: { root: '/tmp/proj', path: 'src/risk.py' } });
    assert.deepEqual(lines.map((l) => l.no), [1, 2]);
    assert.deepEqual(lines.map((l) => l.toks[0]?.text), ['one', 'two']);
  });
});

describe('change mapping', () => {
  it('maps create/edit/delete full-content pairs to pane hunks', () => {
    const files = changesToFiles([
      { path: 'new.py', before: null, after: 'a\nb\n' },
      { path: 'src/risk.py', before: 'keep\nold\ntail\n', after: 'keep\nnew\ntail\n' },
      { path: 'gone.py', before: 'x\ny\n', after: null },
    ]);
    assert.equal(files.length, 3);
    assert.deepEqual(files[0], {
      path: 'new.py',
      isNew: true,
      hunks: [{
        id: 'live:new.py',
        header: '',
        lines: [
          { kind: 'add', text: 'a', newNo: 1 },
          { kind: 'add', text: 'b', newNo: 2 },
        ],
      }],
    });
    assert.deepEqual(files[1]?.hunks[0]?.lines, [
      { kind: 'ctx', text: 'keep', oldNo: 1, newNo: 1 },
      { kind: 'del', text: 'old', oldNo: 2 },
      { kind: 'add', text: 'new', newNo: 2 },
      { kind: 'ctx', text: 'tail', oldNo: 3, newNo: 3 },
    ]);
    assert.deepEqual(files[2]?.hunks[0]?.lines, [
      { kind: 'del', text: 'x', oldNo: 1 },
      { kind: 'del', text: 'y', oldNo: 2 },
    ]);
    assert.equal(files[2]?.isNew, undefined);
  });

  it('loads changes under the agent-pane account constant and cached root', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const files = await loadProjectChanges(fakeInvoke(calls));
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'code_changes']);
    assert.deepEqual(calls[1]?.args, { account: AGENT_PANE_ACCOUNT, root: '/tmp/proj' });
    assert.equal(AGENT_PANE_ACCOUNT, 'agent-pane');
    assert.deepEqual(files.map((f) => f.path), ['new.py', 'src/risk.py', 'gone.py']);
    assert.deepEqual(files[1]?.hunks[0]?.lines.map((l) => l.kind), ['ctx', 'del', 'add']);
  });

  it('carries the matched record id/revision into each file (proposed wins)', () => {
    const records: RecordView[] = [
      { id: 'e-old', path: 'src/risk.py', kind: 'edit', phase: 'applied', revision: 1, before: null, after: null },
      { id: 'e-risk', path: 'src/risk.py', kind: 'edit', phase: 'proposed', revision: 2, before: null, after: null },
      { id: 'e-new', path: 'new.py', kind: 'create', phase: 'proposed', revision: 0, before: null, after: null },
    ];
    const files = changesToFiles([
      { path: 'new.py', before: null, after: 'a\n' },
      { path: 'src/risk.py', before: 'x\n', after: 'y\n' },
      { path: 'gone.py', before: 'x\n', after: null },
    ], records);
    assert.equal(files[0]?.recordId, 'e-new');
    assert.equal(files[0]?.revision, 0);
    assert.equal(files[1]?.recordId, 'e-risk');
    assert.equal(files[1]?.revision, 2);
    assert.equal(files[2]?.recordId, undefined);
    assert.equal(recordForPath(records, 'src/risk.py')?.id, 'e-risk');
    assert.equal(recordForPath(records, 'nope.py'), undefined);
  });

  it('loads the full payload under an explicit (threaded) account', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const payload = await loadProjectChangesPayload(fakeInvoke(calls), 'real-acct-42');
    assert.deepEqual(calls[1]?.args, { account: 'real-acct-42', root: '/tmp/proj' });
    assert.deepEqual(payload.records.map((r) => r.id), ['e-new', 'e-old', 'e-risk']);
    assert.equal(payload.files[1]?.recordId, 'e-risk');
    assert.equal(payload.files[1]?.revision, 2);
  });
});

describe('accept/reject-all journal loops', () => {
  const rec = (id: string, phase: RecordView['phase'], revision: number, path = 'src/risk.py'): RecordView => ({
    id, path, kind: 'edit', phase, revision, before: 'b\n', after: 'a\n',
  });

  it('accept applies proposed records via code_review and skips applied', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const outcome = await acceptAllChanges(
      [rec('e1', 'proposed', 2), rec('e2', 'applied', 1), rec('e3', 'proposed', 0)],
      'acct-9', fakeInvoke(calls),
    );
    assert.deepEqual(calls.map((c) => c.command), ['agent_current_dir', 'code_review', 'code_review']);
    assert.deepEqual(calls[1]?.args, { account: 'acct-9', root: '/tmp/proj', id: 'e1', revision: 2 });
    assert.deepEqual(calls[2]?.args, { account: 'acct-9', root: '/tmp/proj', id: 'e3', revision: 0 });
    assert.deepEqual(outcome.done.map((r) => r.id), ['e1', 'e3']);
    assert.deepEqual(outcome.failures, []);
    assert.deepEqual(outcome.skipped.map((r) => r.id), ['e2']);
  });

  it('accept collects a per-record failure and continues the loop', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const outcome = await acceptAllChanges(
      [rec('e1', 'proposed', 0), rec('bad', 'proposed', 0), rec('e3', 'proposed', 0)],
      'acct-9', fakeInvoke(calls, false, 'bad'),
    );
    assert.deepEqual(outcome.done.map((r) => r.id), ['e1', 'e3']);
    assert.deepEqual(outcome.failures, [
      { id: 'bad', path: 'src/risk.py', error: 'review failed for bad' },
    ]);
  });

  it('reject forgets proposed/conflict, undoes applied, skips in-flight', async () => {
    resetProjectRootCache();
    const calls: Call[] = [];
    const outcome = await rejectAllChanges(
      [rec('e1', 'proposed', 2), rec('e2', 'applied', 1), rec('e3', 'conflict', 0), rec('e4', 'applying', 0)],
      'acct-9', fakeInvoke(calls),
    );
    assert.deepEqual(calls.map((c) => c.command), [
      'agent_current_dir', 'code_forget_edit', 'code_undo', 'code_forget_edit',
    ]);
    assert.deepEqual(calls[1]?.args, { account: 'acct-9', root: '/tmp/proj', id: 'e1', revision: 2 });
    assert.deepEqual(calls[2]?.args, { account: 'acct-9', root: '/tmp/proj', id: 'e2', revision: 1 });
    assert.deepEqual(calls[3]?.args, { account: 'acct-9', root: '/tmp/proj', id: 'e3', revision: 0 });
    assert.deepEqual(outcome.done.map((r) => r.id), ['e1', 'e2', 'e3']);
    assert.deepEqual(outcome.skipped.map((r) => r.id), ['e4']);
  });
});
