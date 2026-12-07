// Reconcile fixtures (D2/D2a, S2-3, S7-1): the recoverable-approval
// allowlist table with bounds, verbatim settle markers, queue/plan/
// checkpoint/mode validation, journal-verdict refinement.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  RECOVERABLE_APPROVAL_TOOLS,
  SETTLE_MARKER_NOT_STARTED,
  SETTLE_MARKER_STARTED,
  assessApprovalRecovery,
  reconcileTask,
  type ReconcileOptions,
} from './repair.ts';
import type { TaskRecord } from './schema.ts';

const ROOT_OPTS: ReconcileOptions = { projectRoot: '/work/app' };

function pendingTask(
  tool: string,
  args: string,
  extra: Partial<TaskRecord> = {},
  directory = '/work/app/src',
): TaskRecord {
  return {
    id: 't1',
    pendingApproval: { callId: 'c1', directory, tool },
    turns: [
      { role: 'user', content: 'do it' },
      { role: 'assistant', content: '', calls: [{ id: 'c1', name: tool, arguments: args }] },
    ],
    ...extra,
  };
}

const started = (t: TaskRecord) => reconcileTask(t, ROOT_OPTS);

describe('approval recovery allowlist (D2 table)', () => {
  const validArgs: Record<string, string> = {
    list_files: '{"path":"src"}',
    read_file: '{"path":"src/a.ts"}',
    read_document: '{"path":"src/a.ts"}',
    find_paths: '{"query":"needle"}',
    search_files: '{"query":"needle"}',
    project_matches: '{"query":"needle"}',
    git_status: '{}',
    project_context: '{}',
  };
  for (const tool of RECOVERABLE_APPROVAL_TOOLS) {
    it(`${tool} restores with bounded args in-root`, () => {
      const verdict = assessApprovalRecovery(pendingTask(tool, validArgs[tool]), ROOT_OPTS);
      assert.equal(verdict.action, 'restore');
      assert.equal(verdict.tool, tool);
    });
  }

  it('allowlist is exactly the eight frozen read tools', () => {
    assert.deepEqual([...RECOVERABLE_APPROVAL_TOOLS].sort(), [
      'find_paths', 'git_status', 'list_files', 'project_context',
      'project_matches', 'read_document', 'read_file', 'search_files',
    ]);
  });

  const settleCases: { name: string; task: TaskRecord; reasonIncludes: string }[] = [
    { name: 'staged edit settles outcome-unknown', task: pendingTask('stage_document', '{"path":"a.ts","content":"x"}'), reasonIncludes: 'allowlist' },
    { name: 'check command settles outcome-unknown', task: pendingTask('run_project_command', '{"program":"cargo"}'), reasonIncludes: 'allowlist' },
    { name: 'string arg over 1024 bytes', task: pendingTask('read_file', JSON.stringify({ path: 'p'.repeat(1025) })), reasonIncludes: '1024' },
    { name: 'total args over 4096 bytes', task: pendingTask('find_paths', JSON.stringify({ query: 'q'.repeat(5000) })), reasonIncludes: '4096' },
    { name: 'unknown argument field', task: pendingTask('read_file', '{"path":"a.ts","bogus":1}'), reasonIncludes: 'unknown argument field' },
    { name: 'missing required path', task: pendingTask('read_file', '{}'), reasonIncludes: 'required argument' },
    { name: 'unparseable arguments', task: pendingTask('read_file', 'not json'), reasonIncludes: 'not parseable' },
    { name: 'directory outside root', task: pendingTask('read_file', '{"path":"a.ts"}', {}, '/elsewhere'), reasonIncludes: 'directory' },
    { name: 'directory missing', task: pendingTask('read_file', '{"path":"a.ts"}', {}, ''), reasonIncludes: 'directory' },
  ];
  for (const entry of settleCases) {
    it(entry.name, () => {
      const verdict = assessApprovalRecovery(entry.task, ROOT_OPTS);
      assert.equal(verdict.action, 'settle-started');
      assert.ok(verdict.reason.includes(entry.reasonIncludes), verdict.reason);
    });
  }
});

describe('settle markers verbatim (D2a)', () => {
  it('started closer text + interrupted trace, pending cleared', () => {
    const result = started(pendingTask('stage_document', '{"path":"a.ts"}'));
    assert.equal(result.settledCallIds.length, 1);
    const closer = result.task.turns[result.task.turns.length - 1];
    assert.equal(closer.role, 'tool');
    assert.equal(closer.toolId, 'c1');
    assert.equal(closer.content, 'The previous run ended before this tool result was saved.');
    assert.equal(closer.content, SETTLE_MARKER_STARTED);
    assert.equal(closer.trace?.state, 'interrupted');
    assert.equal(result.task.pendingApproval, undefined);
  });

  it('not-started closer when journal says not-started', () => {
    const result = reconcileTask(pendingTask('stage_document', '{"path":"a.ts"}'), {
      ...ROOT_OPTS,
      journalVerdict: 'not-started',
    });
    assert.equal(result.approval.action, 'settle-not-started');
    const closer = result.task.turns[result.task.turns.length - 1];
    assert.equal(closer.content, SETTLE_MARKER_NOT_STARTED);
    assert.equal(
      closer.content,
      'The previous run ended before this tool result was saved. It did not start, so it is safe to run again.',
    );
  });

  it('journal unknown never re-offers; missing call is not-started', () => {
    const unknownTask = pendingTask('read_file', '{"path":"a.ts"}');
    assert.equal(
      reconcileTask(unknownTask, { ...ROOT_OPTS, journalVerdict: 'unknown' }).approval.action,
      'settle-started',
    );
    const ghost = pendingTask('read_file', '{"path":"a.ts"}', {
      pendingApproval: { callId: 'ghost', directory: '/work/app' },
    });
    const verdict = assessApprovalRecovery(ghost, ROOT_OPTS);
    assert.equal(verdict.action, 'settle-not-started');
    assert.equal(verdict.reason, 'call-not-found-in-tail');
  });

  it('already-resolved pending approval clears with no synthetic turn', () => {
    const t = pendingTask('read_file', '{"path":"a.ts"}');
    t.turns.push({ role: 'tool', toolId: 'c1', content: 'bytes' });
    const result = started(t);
    assert.equal(result.approval.action, 'clear-resolved');
    assert.equal(result.task.pendingApproval, undefined);
    assert.equal(result.settledCallIds.length, 0);
    assert.equal(result.task.turns.length, 3);
  });

  it('bare interrupted tail settles started by default, not-started on journal fact', () => {
    const bare: TaskRecord = {
      id: 't',
      turns: [
        { role: 'assistant', content: '', calls: [{ id: 'c9', name: 'read_file', arguments: '{"path":"a"}' }] },
      ],
    };
    const asStarted = reconcileTask(bare);
    assert.equal(asStarted.task.turns[1].content, SETTLE_MARKER_STARTED);
    const asNotStarted = reconcileTask(bare, { journalVerdict: 'not-started' });
    assert.equal(asNotStarted.task.turns[1].content, SETTLE_MARKER_NOT_STARTED);
  });
});

describe('queue / plan / checkpoint / mode validation (D2)', () => {
  it('checkpoint through a tool turn invalidates only the checkpoint', () => {
    const t: TaskRecord = {
      id: 't',
      checkpoint: { through: 3, complete: true, text: 'x' },
      turns: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: '', calls: [{ id: 'c1', name: 'read_file', arguments: '{}' }] },
        { role: 'tool', toolId: 'c1', content: 'done' },
      ],
    };
    const result = reconcileTask(t);
    assert.equal(result.task.checkpoint, undefined);
    assert.equal(result.task.id, 't');
    assert.ok(result.issues.some((i) => i.includes('checkpoint invalidated')));
  });

  it('invalid synthesis through drops only the synthesis subfield', () => {
    const t: TaskRecord = {
      id: 't',
      checkpoint: {
        through: 1, complete: true, text: 'arch',
        synthesis: { through: 3, text: 'sum' },
      },
      turns: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: '', calls: [{ id: 'c1', name: 'read_file', arguments: '{}' }] },
        { role: 'tool', toolId: 'c1', content: 'done' },
      ],
    };
    const result = reconcileTask(t);
    assert.equal(result.task.checkpoint?.through, 1);
    assert.equal(result.task.checkpoint?.synthesis, undefined);
  });

  it('plan over the 10000-char clip is invalidated individually', () => {
    const over = reconcileTask({
      id: 't', turns: [],
      plan: { text: 'x'.repeat(10_001), through: 0, version: 1 },
    });
    assert.equal(over.task.plan, undefined);
    const ok = reconcileTask({
      id: 't', turns: [],
      plan: { text: 'x'.repeat(10_000), through: 0, version: 1 },
    });
    assert.ok(ok.task.plan !== undefined);
  });

  it('unknown mode drops; legacy string queue normalises; bad phase fixes', () => {
    const badMode = { id: 't', turns: [], mode: 'bogus', extra: 1 } as unknown as TaskRecord;
    const modeFixed = reconcileTask(badMode);
    assert.equal(modeFixed.task.mode, undefined);
    assert.equal((modeFixed.task as { extra?: number }).extra, 1);

    const legacy = { id: 't', turns: [], queuedPrompt: 'later' } as unknown as TaskRecord;
    const queued = reconcileTask(legacy);
    assert.deepEqual(queued.task.queuedPrompt, { text: 'later', deliveryPhase: 'currentTurn' });

    const badPhase: TaskRecord = {
      id: 't', turns: [],
      queuedPrompt: { text: 'x', deliveryPhase: 'bogus' as never },
    };
    const fixed = reconcileTask(badPhase);
    assert.equal(fixed.task.queuedPrompt?.deliveryPhase, 'currentTurn');
    assert.ok(fixed.issues.some((i) => i.includes('deliveryPhase')));
  });
});
