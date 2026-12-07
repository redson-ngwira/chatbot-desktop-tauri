// Parallel-read scheduling fixtures (S2-14/F19-T1): planner segments
// (cap-4 read chunks, Edit/Check/MCP/unknown barriers), rolling-pool
// overlap with ticket-order settle, cancelled-unstarted synthetic
// settle + started drain, executor-throw settle-once, and the
// rounds.ts seam (3 reads overlap, the edit barrier waits for all
// of them, tool turns land in ticket order). No live model/network.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import { deriveEffectiveBudgets } from '../../window/limits.ts';
import type { TaskRecord } from '../../record/schema.ts';
import type { AccountReply } from '../run/accountTurn.ts';
import {
  executeReadSegment, executeScheduledCalls, isParallelReadName,
  planSegments, PARALLEL_READ_CAP,
} from './parallelReads.ts';
import { runRounds } from '../run/rounds.ts';
import { TOOL_SKIPPED, type ToolCallOutcome } from './toolCalls.ts';

function call(id: string, name = 'read_file'): ToolCall {
  return { id, name, arguments: '{"path":"a.txt"}' };
}

function outcome(content: string): ToolCallOutcome {
  return { content, failed: false, skipped: false, trace: { state: 'completed' }, instructionTouch: false };
}

describe('planner (S2-14)', () => {
  it('admits exactly the eight read names, fail-closed otherwise', () => {
    for (const name of ['list_files', 'read_file', 'read_document', 'find_paths', 'search_files', 'project_matches', 'git_status', 'project_context']) {
      assert.equal(isParallelReadName(name), true, name);
    }
    for (const name of ['stage_document', 'run_project_command', 'mcp__srv__tool', 'unknown_tool', '']) {
      assert.equal(isParallelReadName(name), false, name);
    }
    assert.equal(PARALLEL_READ_CAP, 4);
  });

  it('chunks consecutive reads at cap 4 and isolates barriers in order', () => {
    const calls = [
      call('r1'), call('r2', 'list_files'), call('r3', 'search_files'), call('r4'),
      call('r5'), call('e1', 'stage_document'), call('r6'),
      call('c1', 'run_project_command'), call('r7'),
    ];
    const segments = planSegments(calls);
    assert.deepEqual(
      segments.map((s) => s.type),
      ['reads', 'reads', 'barrier', 'reads', 'barrier', 'reads'],
    );
    assert.deepEqual(
      (segments[0] as { calls: ToolCall[] }).calls.map((c) => c.id),
      ['r1', 'r2', 'r3', 'r4'],
    );
    assert.equal((segments[2] as { call: ToolCall }).call.id, 'e1');
    assert.equal((segments[2] as { call: ToolCall }).call.name, 'stage_document');
  });

  it('empty batch plans no segments', () => {
    assert.deepEqual(planSegments([]), []);
  });
});

describe('executeReadSegment', () => {
  it('overlaps up to cap (rolling) and settles in ticket order despite reverse completion', async () => {
    const calls = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => call(id));
    const started: string[] = [];
    const releasers = new Map<string, () => void>();
    const done = executeReadSegment(calls, async (c) => {
      started.push(c.id);
      await new Promise<void>((resolve) => releasers.set(c.id, resolve));
      return outcome(`ran ${c.id}`);
    });
    // Let the pool start its first wave.
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(started, ['c1', 'c2', 'c3', 'c4'], 'cap 4 in flight, 5th queued');
    releasers.get('c2')?.();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(started, ['c1', 'c2', 'c3', 'c4', 'c5'], 'settled slot admits the next read');
    // Complete in scrambled order; settle order must stay ticket order.
    releasers.get('c5')?.();
    releasers.get('c1')?.();
    releasers.get('c4')?.();
    releasers.get('c3')?.();
    const settled = await done;
    assert.deepEqual(settled.map((o) => o.content), ['ran c1', 'ran c2', 'ran c3', 'ran c4', 'ran c5']);
  });

  it('cancelled-unstarted settle synthetically; started drain; exactly one outcome each', async () => {
    const controller = new AbortController();
    const calls = ['c1', 'c2', 'c3'].map((id) => call(id));
    const executed: string[] = [];
    const settled = await executeReadSegment(calls, async (c) => {
      executed.push(c.id);
      controller.abort();
      return outcome(`ran ${c.id}`);
    }, { signal: controller.signal, cap: 1 });
    assert.deepEqual(executed, ['c1'], 'only the started call ran');
    assert.equal(settled[0].content, 'ran c1');
    for (const skipped of settled.slice(1)) {
      assert.equal(skipped.content, TOOL_SKIPPED);
      assert.equal(skipped.skipped, true);
      assert.equal(skipped.failed, false);
    }
    assert.equal(settled.length, 3);
  });

  it('already-aborted signal settles every call synthetically without executing', async () => {
    const controller = new AbortController();
    controller.abort();
    let runs = 0;
    const settled = await executeReadSegment([call('c1'), call('c2')], async () => {
      runs += 1;
      return outcome('x');
    }, { signal: controller.signal });
    assert.equal(runs, 0);
    assert.ok(settled.every((o) => o.skipped));
  });

  it('an executor throw settles that call failed and does not lose the rest', async () => {
    const settled = await executeReadSegment([call('c1'), call('c2'), call('c3')], async (c) => {
      if (c.id === 'c2') throw new Error('boom');
      return outcome(`ran ${c.id}`);
    });
    assert.equal(settled[0].content, 'ran c1');
    assert.equal(settled[1].failed, true);
    assert.ok(/boom/.test(settled[1].content));
    assert.equal(settled[2].content, 'ran c3');
  });
});

describe('executeScheduledCalls barriers (S2-14 fixture)', () => {
  it('batch of 3 reads + 1 edit: edit waits for all reads; stop mid-batch settles each exactly once', async () => {
    const calls = [call('r1'), call('r2'), call('r3'), call('e1', 'stage_document')];
    const events: string[] = [];
    const settled = await executeScheduledCalls(calls, async (c) => {
      events.push(`start:${c.id}`);
      await new Promise((r) => setTimeout(r, 5));
      events.push(`end:${c.id}`);
      return outcome(`ran ${c.id}`);
    });
    const editStart = events.indexOf('start:e1');
    for (const id of ['r1', 'r2', 'r3']) {
      assert.ok(events.indexOf(`end:${id}`) < editStart, `${id} settled before the barrier started`);
    }
    assert.deepEqual(settled.map((o) => o.content), ['ran r1', 'ran r2', 'ran r3', 'ran e1']);
  });
});

describe('rounds seam (S2-14 hook)', () => {
  it('3 reads overlap, edit barrier waits, tool turns land in ticket order', async () => {
    let seq = 0;
    const model = { id: 'm1', tools: true, codingInputTokens: 100_000 };
    const budgets = deriveEffectiveBudgets({ codingInputTokens: 100_000 }, { sourceBytes: 0, directoryBytes: 0 });
    const reply = (over: Partial<AccountReply> = {}): AccountReply => ({
      text: 'ok', calls: [], complete: true, logicalId: `L${++seq}`, attemptId: `A${seq}`,
      diagnostics: { malformedLines: 0, bytes: 10, frames: 1, droppedDeltas: 0, droppedDeltaBytes: 0 }, ...over,
    });
    const calls = [
      call('r1'), call('r2', 'list_files'), call('r3', 'search_files'),
      call('e1', 'stage_document'),
    ];
    const replies = [reply({ text: '', calls }), reply({ text: 'done' })];
    const events: string[] = [];
    const task: TaskRecord = { id: 't1', turns: [{ role: 'user', content: 'hi', id: 'u1' }] };
    const result = await runRounds(task, {
      signal: new AbortController().signal,
      mode: 'build',
      model,
      budgets,
      transport: async () => replies.shift() as AccountReply,
      executeToolCall: async (c): Promise<ToolCallOutcome> => {
        events.push(`start:${c.id}`);
        await new Promise((r) => setTimeout(r, c.name === 'stage_document' ? 1 : 15));
        events.push(`end:${c.id}`);
        return outcome(`ran ${c.id}`);
      },
      persist: async () => undefined,
      now: () => 1000,
      newId: () => `id-${++seq}`,
    });
    assert.equal(result.stopReason, 'done');
    const editStart = events.indexOf('start:e1');
    for (const id of ['r1', 'r2', 'r3']) {
      assert.ok(events.indexOf(`end:${id}`) < editStart, `${id} drained before barrier`);
      assert.ok(events.indexOf(`start:${id}`) < events.indexOf('end:r1'), 'reads overlapped');
    }
    const toolTurns = result.task.turns.filter((t) => t.role === 'tool');
    assert.deepEqual(toolTurns.map((t) => t.toolId), ['r1', 'r2', 'r3', 'e1'], 'ticket-order settle');
    assert.deepEqual(toolTurns.map((t) => t.content), ['ran r1', 'ran r2', 'ran r3', 'ran e1']);
  });
});
