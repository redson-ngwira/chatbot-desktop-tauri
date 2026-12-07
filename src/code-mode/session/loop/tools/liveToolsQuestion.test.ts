// Producer seams (wiring): live tool rows (prepared->running->settled
// with bounded args), ask_question producer (pending snapshot ->
// answer/stop/timeout -> one normal tool turn, host never called),
// and record permissions reaching begin_run. Scripted ports only.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import { createCoalescingWriter } from '../../store/coalescingWriter.ts';
import { createHistoriesAdapter, type HistoriesBackend } from '../../store/indexedAdapter.ts';
import type { TaskRecord } from '../../record/schema.ts';
import { createAccountCatalog } from '../../catalog/accountCatalog.ts';
import type { AccountTransport } from '../run/accountTurn.ts';
import {
  createToolCallRunner, sanitiseLiveToolArgs, TOOL_SKIPPED,
  type LiveToolEvent, type PendingQuestion, type ToolPorts,
} from './toolCalls.ts';
import { createTaskRunCoordinator, type SendDeps, type SendPorts } from '../run/send.ts';

const enc = new TextEncoder();
async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 1));
  }
  assert.ok(cond(), 'condition timed out');
}
const qArgs = JSON.stringify({
  question: 'Ship it?',
  options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }],
});
function runnerHarness(over: { live?: LiveToolEvent[]; pendingSeen?: (PendingQuestion | null)[] } = {}) {
  const calls: string[] = [];
  const ports: ToolPorts = {
    prepare: async (id, name) => {
      calls.push(`prepare:${name}`);
      return { ticketId: 't-1', callId: id, tool: name, kind: 'read', requirement: 'automatic', needsApproval: false, grantKey: null };
    },
    execute: async () => {
      calls.push('execute');
      return { callId: 'c1', tool: 'read_file', ok: true, output: 'contents', trace: { ticketId: 't-1', kind: 'read', requirement: 'automatic', outcome: 'automatic' } };
    },
  };
  const runner = createToolCallRunner({
    ports, directory: '/work',
    persistPending: async () => undefined,
    clearPersisted: async () => undefined,
    onLiveTool: over.live ? (e) => over.live?.push(e) : undefined,
    onPendingQuestion: over.pendingSeen ? (q) => over.pendingSeen?.push(q) : undefined,
    now: () => 1000,
  });
  return { runner, calls };
}

describe('live tool rows', () => {
  it('sequence prepared->running->settled with args and final output', async () => {
    const live: LiveToolEvent[] = [];
    const h = runnerHarness({ live });
    const out = await h.runner.executeToolCall(
      { id: 'c1', name: 'read_file', arguments: '{"path":"a.txt"}' },
      { originTurnId: 't1' },
    );
    assert.equal(out.content, 'contents');
    assert.deepEqual(live.map((e) => e.phase), ['prepared', 'running', 'settled']);
    assert.deepEqual(live[0].args, { path: 'a.txt' });
    assert.equal(live[2].output, 'contents');
    assert.ok(live.every((e) => e.callId === 'c1' && e.name === 'read_file'));
  });

  it('args are bounded to the 32 KiB cap', () => {
    const bounded = sanitiseLiveToolArgs({ path: 'x'.repeat(40_000) });
    assert.ok(typeof bounded === 'string');
    assert.ok(enc.encode(bounded as string).length <= 32 * 1024);
  });
});

describe('ask_question producer (runner)', () => {
  it('pending snapshot -> answer ids resolve one tool turn; host never called', async () => {
    const seen: (PendingQuestion | null)[] = [];
    const live: LiveToolEvent[] = [];
    const h = runnerHarness({ live, pendingSeen: seen });
    const running = h.runner.executeToolCall(
      { id: 'q1', name: 'ask_question', arguments: qArgs },
      { originTurnId: 't1' },
    );
    await until(() => h.runner.pendingQuestion() !== null);
    const pending = h.runner.pendingQuestion();
    assert.deepEqual(pending, {
      callId: 'q1', question: 'Ship it?',
      options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }],
      multiSelect: false, timeoutMs: null,
      blocking: true, allowOther: true, deadlineMs: null,
    });
    assert.equal(h.runner.answerQuestion('q1', { selectedOptionIds: ['yes'] }), true);
    assert.equal(h.runner.answerQuestion('q1', { selectedOptionIds: ['no'] }), false, 'resolve-once');
    const out = await running;
    assert.equal(out.content, 'Answer to "Ship it?": Yes');
    assert.equal(out.skipped, false);
    assert.deepEqual(h.calls, [], 'host prepare/execute never called');
    assert.equal(h.runner.pendingQuestion(), null);
    assert.equal(seen[0]?.callId, 'q1');
    assert.equal(seen[seen.length - 1], null);
    assert.deepEqual(live.map((e) => e.phase), ['prepared', 'running', 'settled']);
  });

  it('string answer (QuestionCard label) and free text both land in content', async () => {
    const h = runnerHarness();
    const running = h.runner.executeToolCall(
      { id: 'q2', name: 'ask_question', arguments: qArgs },
      { originTurnId: 't1' },
    );
    await until(() => h.runner.pendingQuestion() !== null);
    assert.equal(h.runner.answerQuestion('q2', 'Yes'), true);
    assert.equal((await running).content, 'Answer to "Ship it?": Yes');
  });

  it('skipQuestion and stopWaiters resolve skip; deadline surfaces for timeout', async () => {
    const h = runnerHarness();
    const running = h.runner.executeToolCall(
      { id: 'q3', name: 'ask_question', arguments: JSON.stringify({ question: 'Pick?', options: ['a', 'b'], timeoutMs: 60_000 }) },
      { originTurnId: 't1' },
    );
    await until(() => h.runner.pendingQuestion() !== null);
    assert.equal(h.runner.pendingQuestion()?.deadlineMs, 61_000, 'now=1000 + timeoutMs');
    assert.equal(h.runner.skipQuestion('q3'), true);
    const out = await running;
    assert.equal(out.skipped, true);
    assert.equal(out.content, TOOL_SKIPPED);

    const h2 = runnerHarness();
    const running2 = h2.runner.executeToolCall(
      { id: 'q4', name: 'ask_question', arguments: qArgs },
      { originTurnId: 't1' },
    );
    await until(() => h2.runner.pendingQuestion() !== null);
    h2.runner.stopWaiters();
    const out2 = await running2;
    assert.equal(out2.skipped, true);
    assert.equal(out2.trace.origin, 'stop');
    assert.equal(h2.runner.pendingQuestion(), null);
  });

  it('timeout auto-skips after timeoutMs', async () => {
    const h = runnerHarness();
    const started = Date.now();
    const out = await h.runner.executeToolCall(
      { id: 'q5', name: 'ask_question', arguments: JSON.stringify({ question: 'Pick?', options: ['a'], timeoutMs: 15 }) },
      { originTurnId: 't1' },
    );
    assert.ok(Date.now() - started >= 10, 'waited for the countdown');
    assert.equal(out.skipped, true);
    assert.equal(out.trace.origin, 'timeout');
  });

  it('malformed question args refused without a pending question or host call', async () => {
    const h = runnerHarness();
    const out = await h.runner.executeToolCall(
      { id: 'q6', name: 'ask_question', arguments: '{"question":"Q?"}' },
      { originTurnId: 't1' },
    );
    assert.equal(out.failed, true);
    assert.equal(h.runner.pendingQuestion(), null);
    assert.deepEqual(h.calls, []);
  });
});

// --- Coordinator integration: question turn + permissions begin payload ---

function fakeBackend(): HistoriesBackend {
  const store = new Map<string, unknown>();
  return {
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}
function coordinatorHarness() {
  const live: LiveToolEvent[] = [];
  const pendingSeen: (PendingQuestion | null)[] = [];
  const bodies: string[] = [];
  const begins: { permissions?: { stageEdits: boolean; runChecks: boolean } }[] = [];
  let prepareCalls = 0;
  let transportCalls = 0;
  const transport: AccountTransport = async (input) => {
    transportCalls += 1;
    bodies.push(JSON.stringify(input.body));
    const frame = transportCalls === 1
      ? `{"type":"complete","text":"","calls":[{"id":"q1","name":"ask_question","arguments":${JSON.stringify(qArgs)}}]}\n`
      : '{"type":"complete","text":"done after answer"}\n';
    return (async function* () { yield enc.encode(frame); })();
  };
  const catalog = createAccountCatalog({
    accountId: 'acct-1',
    fetchOriginInfo: async () => ({ origin: 'https://api.example.test', source: 'env', accountHash: 'h1' }),
    fetchCatalog: async () => ({
      models: [{ id: 'm1', label: 'Model 1', tools: true, codingInputTokens: 100_000, contextWindow: 200_000 }],
      defaultModelId: 'm1',
    }),
  });
  const ports: SendPorts = {
    beginRun: async (args) => {
      begins.push({ permissions: args.permissions });
      return { runId: 'run-1', root: '/work', mode: 'build', permissions: { stageEdits: true, runChecks: true } };
    },
    endRun: async () => undefined,
    projectContext: async () => ({ sources: [], notices: [] }),
    toolPorts: {
      prepare: async (id, name) => {
        prepareCalls += 1;
        return { ticketId: 't-1', callId: id, tool: name, kind: 'read', requirement: 'automatic', needsApproval: false, grantKey: null };
      },
      execute: async () => ({ callId: 'q1', tool: 'ask_question', ok: true, output: 'host ran it', trace: { ticketId: 't-1', kind: 'read', requirement: 'automatic', outcome: 'automatic' } }),
    },
  };
  const deps: SendDeps = {
    writer: createCoalescingWriter(createHistoriesAdapter(fakeBackend())),
    scope: { accountId: 'acct-1', root: '/work' }, catalog, ports, transport,
    getReadiness: () => ({ status: 'ready', error: null }),
    waitForReady: async () => undefined,
    onLiveTool: (e) => live.push(e),
    onPendingQuestion: (q) => pendingSeen.push(q),
    now: () => 5000,
    newId: () => 'turn-new-1',
    synthesiseEnabled: false,
  };
  return { deps, live, pendingSeen, bodies, begins, prepareCalls: () => prepareCalls };
}
function coordTask(over: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', modelId: 'm1', turns: [{ role: 'user', content: 'earlier', id: 'u0' }], ...over };
}

describe('ask_question producer (coordinator)', () => {
  it('pendingQuestion snapshot -> answerQuestion feeds the next tool turn; record permissions begin', async () => {
    const h = coordinatorHarness();
    await h.deps.catalog.refresh();
    const coordinator = createTaskRunCoordinator(h.deps);
    const sending = coordinator.send({
      task: coordTask({ permissions: { stageEdits: false, runChecks: true } }),
      text: 'go', mode: 'build', root: '/work', accountId: 'acct-1',
    });
    await until(() => coordinator.pendingQuestion() !== null);
    assert.equal(coordinator.pendingQuestion()?.question, 'Ship it?');
    assert.equal(coordinator.answerQuestion('q1', { selectedOptionIds: ['yes'], freeText: 'ship today' }), true);
    const result = await sending;
    assert.equal(result.ok, true);
    assert.equal(h.prepareCalls(), 0, 'session intercepts before host prepare');
    assert.deepEqual(h.begins[0].permissions, { stageEdits: false, runChecks: true });
    const toolTurn = result.task.turns.find((t) => t.role === 'tool' && t.toolId === 'q1');
    assert.equal(toolTurn?.content, 'Answer to "Ship it?": Yes\nOther: ship today');
    assert.ok(h.bodies[1]?.includes('ship today'), 'answer rides the next normal turn');
    assert.deepEqual(
      h.live.filter((e) => e.callId === 'q1').map((e) => e.phase),
      ['prepared', 'running', 'settled'],
    );
    assert.equal(pendingSeenLast(h.pendingSeen), null);
  });

  it('explicit input permissions win over the record home', async () => {
    const h = coordinatorHarness();
    await h.deps.catalog.refresh();
    const coordinator = createTaskRunCoordinator(h.deps);
    const sending = coordinator.send({
      task: coordTask({ permissions: { stageEdits: false, runChecks: false } }),
      text: 'go', mode: 'build', root: '/work', accountId: 'acct-1',
      permissions: { stageEdits: true, runChecks: true },
    });
    await until(() => coordinator.pendingQuestion() !== null);
    coordinator.skipQuestion('q1');
    await sending;
    assert.deepEqual(h.begins[0].permissions, { stageEdits: true, runChecks: true });
  });
});
function pendingSeenLast(seen: (PendingQuestion | null)[]): PendingQuestion | null {
  return seen[seen.length - 1] ?? null;
}
