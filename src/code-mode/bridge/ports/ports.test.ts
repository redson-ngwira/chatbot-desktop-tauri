import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  apiOriginInfo,
  codeFindPaths,
  codeListFiles,
  codeOpenFolder,
  codeProjectMatches,
  codeProjects,
  codeReadDocument,
  codeReadFile,
  codeReopenProject,
  codeRoot,
  codeSearchFiles,
} from './projects.ts';
import {
  codeChanges,
  codeForgetEdit,
  codeProjectContext,
  codeReview,
  codeStageDocument,
  codeStageHunks,
  codeUndo,
} from './proposals.ts';
import {
  codeBeginRun,
  codeEndRun,
  codeExecuteTool,
  codeExecutionCapabilities,
  codePrepareTool,
} from './runs.ts';
import {
  codeClosePreview,
  codeControlPreview,
  codeInspectPreview,
  codeOpenPreview,
} from './preview.ts';
import {
  terminalClose,
  terminalList,
  terminalResize,
  terminalStart,
  terminalWrite,
} from './terminal.ts';
import {
  codeGitAction,
  codeGitStatus,
  codeOpenPullRequest,
  codePullRequestContext,
  codeSwitchWorktree,
  codeWorktreeCreate,
  codeWorktrees,
} from './versioning.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function clean(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
}

/** Fake invoker recording (command, camelCase args); returns `result`. */
function recorder(result: unknown = null): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: clean(args ?? {}) });
    return result as T;
  };
  return { calls, invoke };
}

describe('projects port pass-through (10 firm + RP-A9 platform)', () => {
  it('forwards every command name and camelCase arg unchanged', async () => {
    const { calls, invoke } = recorder([]);
    await codeOpenFolder({ account: 'acct' }, invoke);
    await codeRoot({ account: 'acct' }, invoke);
    await codeProjects({ account: 'acct' }, invoke);
    await codeReopenProject({ account: 'acct', root: '/p' }, invoke);
    await codeListFiles({ root: '/p' }, invoke);
    await codeListFiles({ root: '/p', path: 'src' }, invoke);
    await codeReadFile({ root: '/p', path: 'a.txt' }, invoke);
    await codeReadDocument({ root: '/p', path: 'a.txt' }, invoke);
    await codeFindPaths({ root: '/p', query: 'needle', include: ['*.ts'] }, invoke);
    await codeSearchFiles({ root: '/p', account: 'acct', query: 'x', mode: 'regex' }, invoke);
    await codeProjectMatches({ root: '/p', query: 'x' }, invoke);
    await apiOriginInfo({ accountId: 'acct' }, invoke);
    assert.deepEqual(calls, [
      { command: 'code_open_folder', args: { account: 'acct' } },
      { command: 'code_root', args: { account: 'acct' } },
      { command: 'code_projects', args: { account: 'acct' } },
      { command: 'code_reopen_project', args: { account: 'acct', root: '/p' } },
      { command: 'code_list_files', args: { root: '/p' } },
      { command: 'code_list_files', args: { root: '/p', path: 'src' } },
      { command: 'code_read_file', args: { root: '/p', path: 'a.txt' } },
      { command: 'code_read_document', args: { root: '/p', path: 'a.txt' } },
      { command: 'code_find_paths', args: { root: '/p', query: 'needle', include: ['*.ts'] } },
      { command: 'code_search_files', args: { root: '/p', account: 'acct', query: 'x', mode: 'regex' } },
      { command: 'code_project_matches', args: { root: '/p', query: 'x' } },
      { command: 'api_origin_info', args: { accountId: 'acct' } },
    ]);
  });
});

describe('proposals port pass-through (6 firm)', () => {
  it('forwards stage/changes/review/undo/forget/context', async () => {
    const { calls, invoke } = recorder({});
    await codeStageDocument(
      { account: 'a', root: '/p', id: 'e1', path: 'a.txt', after: 'new' }, invoke,
    );
    await codeStageDocument({ account: 'a', root: '/p', id: 'e1', path: 'a.txt', after: null }, invoke);
    await codeChanges({ account: 'a', root: '/p' }, invoke);
    await codeReview({ account: 'a', root: '/p', id: 'e1', revision: 1 }, invoke);
    await codeUndo({ account: 'a', root: '/p', id: 'e1', revision: 1 }, invoke);
    await codeForgetEdit({ account: 'a', root: '/p', id: 'e1', revision: 1 }, invoke);
    await codeProjectContext({ root: '/p' }, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'code_stage_document', 'code_stage_document', 'code_changes',
      'code_review', 'code_undo', 'code_forget_edit', 'code_project_context',
    ]);
    assert.deepEqual(calls[0]?.args, {
      account: 'a', root: '/p', id: 'e1', path: 'a.txt', after: 'new',
    });
    assert.deepEqual(calls[2]?.args, { account: 'a', root: '/p' });
  });

  it('forwards code_stage_hunks with keepHunks indices (P-diff per-hunk apply)', async () => {
    const { calls, invoke } = recorder({ id: 'e1', revision: 2 });
    const result = await codeStageHunks(
      { account: 'a', root: '/p', id: 'e1', revision: 1, keepHunks: [0, 2] }, invoke,
    );
    assert.deepEqual(result, { id: 'e1', revision: 2 });
    assert.deepEqual(calls, [{
      command: 'code_stage_hunks',
      args: { account: 'a', root: '/p', id: 'e1', revision: 1, keepHunks: [0, 2] },
    }]);
  });
});

describe('versioning port pass-through (6 firm + P14 leg A)', () => {
  it('forwards git/PR/worktree commands', async () => {
    const { calls, invoke } = recorder({});
    await codeGitStatus({ root: '/p' }, invoke);
    await codeGitAction({ root: '/p', action: { kind: 'stage', paths: ['a.ts'] } }, invoke);
    await codePullRequestContext({ root: '/p' }, invoke);
    await codeOpenPullRequest({ root: '/p', prNumber: 7 }, invoke);
    await codeWorktrees({ root: '/p' }, invoke);
    await codeSwitchWorktree({ root: '/p', target: '/wt', editorDirty: false }, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'code_git_status', 'code_git_action', 'code_pull_request_context',
      'code_open_pull_request', 'code_worktrees', 'code_switch_worktree',
    ]);
    assert.deepEqual(calls[1]?.args, {
      root: '/p', action: { kind: 'stage', paths: ['a.ts'] },
    });
    assert.deepEqual(calls[3]?.args, { root: '/p', prNumber: 7 });
  });

  it('leg A wrapper exists for the P14 surface (fake invoker only)', async () => {
    const created = { path: '/wt-x', branch: 'feature/x' };
    const { calls, invoke } = recorder(created);
    const result = await codeWorktreeCreate(
      { root: '/p', name: 'x', branch: 'feature/x', baseRef: 'main' }, invoke,
    );
    assert.deepEqual(result, created);
    assert.deepEqual(calls, [{
      command: 'code_worktree_create',
      args: { root: '/p', name: 'x', branch: 'feature/x', baseRef: 'main' },
    }]);
  });
});

describe('runs port pass-through (5 firm; ticket by value)', () => {
  it('prepare passes id/name/arguments through untouched', async () => {
    const prepared = {
      ticketId: 't1', callId: 'c1', tool: 'stage_document', kind: 'edit',
      requirement: 'needsApproval', needsApproval: true, grantKey: null,
    };
    const { calls, invoke } = recorder(prepared);
    const arguments_ = { path: 'a.ts', after: 'new' };
    const result = await codePrepareTool(
      { id: 'c1', name: 'stage_document', arguments: arguments_ }, invoke,
    );
    assert.deepEqual(result, prepared);
    assert.deepEqual(calls, [{
      command: 'code_prepare_tool',
      args: { id: 'c1', name: 'stage_document', arguments: { path: 'a.ts', after: 'new' } },
    }]);
    // Arguments object passes by reference, never rebuilt.
    assert.equal((calls[0]?.args.arguments as unknown), arguments_);
  });

  it('execute passes ticketId/decision/declineReason by value', async () => {
    const { calls, invoke } = recorder({});
    await codeBeginRun(
      { account: 'a', root: '/p', mode: 'build', permissions: { stageEdits: true, runChecks: false } },
      invoke,
    );
    await codeExecuteTool({ ticketId: 't1', decision: 'once' }, invoke);
    await codeExecuteTool({ ticketId: 't2', decision: 'decline', declineReason: 'no' }, invoke);
    await codeEndRun({ runId: 'r1' }, invoke);
    await codeExecutionCapabilities(invoke);
    assert.deepEqual(calls, [
      {
        command: 'code_begin_run',
        args: {
          account: 'a', root: '/p', mode: 'build',
          permissions: { stageEdits: true, runChecks: false },
        },
      },
      { command: 'code_execute_tool', args: { ticketId: 't1', decision: 'once' } },
      { command: 'code_execute_tool', args: { ticketId: 't2', decision: 'decline', declineReason: 'no' } },
      { command: 'code_end_run', args: { runId: 'r1' } },
      { command: 'code_execution_capabilities', args: {} },
    ]);
  });
});

describe('preview port pass-through (4 firm)', () => {
  it('forwards owner/project-scoped preview commands', async () => {
    const { calls, invoke } = recorder({});
    await codeOpenPreview(
      { owner: 'o', project: '/p', id: 'pv1', address: 'localhost:3000' }, invoke,
    );
    await codeControlPreview(
      { owner: 'o', project: '/p', action: { kind: 'viewport', width: 390, height: 844 } }, invoke,
    );
    await codeInspectPreview({ owner: 'o', project: '/p' }, invoke);
    await codeClosePreview({ owner: 'o', project: '/p' }, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'code_open_preview', 'code_control_preview',
      'code_inspect_preview', 'code_close_preview',
    ]);
    assert.deepEqual(calls[1]?.args, {
      owner: 'o', project: '/p',
      action: { kind: 'viewport', width: 390, height: 844 },
    });
  });
});

describe('terminal port pass-through (5 additive pins)', () => {
  it('forwards owner-scoped terminal commands and returns DTOs untouched', async () => {
    const started = {
      sessionId: 'term-1-x', shellId: 's1', shellPath: '/bin/bash', cols: 80, rows: 24,
    };
    const { calls, invoke } = recorder(started);
    const result = await terminalStart(
      { owner: 'o', project: '/p', cols: 80, rows: 24 }, invoke,
    );
    assert.deepEqual(result, started);
    await terminalWrite({ owner: 'o', project: '/p', sessionId: 'term-1-x', data: 'ls\n' }, invoke);
    await terminalResize(
      { owner: 'o', project: '/p', sessionId: 'term-1-x', cols: 100, rows: 30 }, invoke,
    );
    await terminalClose({ owner: 'o', project: '/p', sessionId: 'term-1-x' }, invoke);
    await terminalList({ owner: 'o', project: '/p' }, invoke);
    assert.deepEqual(calls.map((c) => c.command), [
      'terminal_start', 'terminal_write', 'terminal_resize',
      'terminal_close', 'terminal_list',
    ]);
    assert.deepEqual(calls[1]?.args, {
      owner: 'o', project: '/p', sessionId: 'term-1-x', data: 'ls\n',
    });
    assert.deepEqual(calls[4]?.args, { owner: 'o', project: '/p' });
  });
});
