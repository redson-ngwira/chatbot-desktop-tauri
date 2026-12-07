// Delegation port fixtures (B-U2; RP-U5/U6): wrappers ride
// EXISTING commands only — additive descriptor/depth on
// `code_begin_run` omitted when absent, capabilities/worktrees/
// switch additive fields pass through, run records extracted from
// supplied fields only (never invented), per-agent stop verbatim
// over `code_end_run`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  codeBeginDelegatedRun, codeDelegatedRuns, codeDelegationCapabilities,
  codeSwitchWorktreeForRun, stopDelegatedRun,
} from './delegation.ts';
import type { DescriptorSnapshot, RunRecord } from '../shapes/delegation.ts';

interface Call { command: string; args: Record<string, unknown> }
function recorder(result: unknown): {
  calls: Call[];
  invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
} {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args: args ?? {} });
    return result as T;
  };
  return { calls, invoke };
}

const descriptor: DescriptorSnapshot = {
  version: 1, provider: 'p', model: 'm', effort: 'high', persona: 'scout', toolFilter: ['read_file'],
};
const run: RunRecord = {
  runId: 'r1', taskId: 'kid-1', parentRunId: 'r0', root: '/fleet/a',
  state: 'running', depthFloor: 1, jobs: [],
};

describe('delegation port (B-U2)', () => {
  it('begin rides code_begin_run; additive fields omitted when absent', async () => {
    const full = recorder({ runId: 'r1', root: '/w', mode: 'build', permissions: { stageEdits: true, runChecks: true } });
    await codeBeginDelegatedRun({
      account: 'a', root: '/w', mode: 'build',
      descriptor, parentTaskId: 'parent-1', depthFloor: 1,
    }, full.invoke);
    assert.equal(full.calls[0].command, 'code_begin_run');
    assert.deepEqual(full.calls[0].args.descriptor, descriptor);
    assert.equal(full.calls[0].args.parentTaskId, 'parent-1');
    assert.equal(full.calls[0].args.depthFloor, 1);

    const bare = recorder({});
    await codeBeginDelegatedRun({ account: 'a', root: '/w', mode: 'ask' }, bare.invoke);
    assert.deepEqual(Object.keys(bare.calls[0].args).sort(), ['account', 'mode', 'permissions', 'root']);
    assert.equal(bare.calls[0].args.descriptor, undefined);
  });

  it('capabilities and switch ride their existing commands additively', async () => {
    const caps = recorder({ enforcement: 'full', backend: 'bwrap', reason: '', checkPrograms: [], writableChecks: false, tools: ['read_file'], maxDepth: 3 });
    const got = await codeDelegationCapabilities(caps.invoke);
    assert.equal(caps.calls[0].command, 'code_execution_capabilities');
    assert.equal(got.maxDepth, 3);

    const sw = recorder({ path: '/wt', root: '/wt' });
    await codeSwitchWorktreeForRun({ root: '/r', target: '/wt', runId: 'r1' }, sw.invoke);
    assert.equal(sw.calls[0].command, 'code_switch_worktree');
    assert.equal(sw.calls[0].args.runId, 'r1');
  });

  it('run records come from supplied worktree fields only', async () => {
    const withRuns = recorder([
      { path: '/wt/a', headSha: 'abc', branch: 'b', detached: false, bare: false, locked: null, prunable: null, run },
      { path: '/wt/b', headSha: null, branch: null, detached: true, bare: false, locked: null, prunable: null },
    ]);
    const runs = await codeDelegatedRuns({ root: '/r' }, withRuns.invoke);
    assert.equal(withRuns.calls[0].command, 'code_worktrees');
    assert.deepEqual(runs, [run]);

    const bare = recorder([{ path: '/wt', headSha: null, branch: null, detached: false, bare: false, locked: null, prunable: null }]);
    assert.deepEqual(await codeDelegatedRuns({ root: '/r' }, bare.invoke), []);
  });

  it('per-agent stop rides code_end_run verbatim', async () => {
    const stop = recorder({ runId: 'r1', ended: true, wasExecuting: true });
    const result = await stopDelegatedRun({ runId: 'r1' }, stop.invoke);
    assert.deepEqual(stop.calls, [{ command: 'code_end_run', args: { runId: 'r1' } }]);
    assert.deepEqual(result, { runId: 'r1', ended: true, wasExecuting: true });
  });
});
