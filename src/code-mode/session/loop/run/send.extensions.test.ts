// Send composition fixtures (F17 wiring): checkpoint hooks wrap the
// tool ports inside the ticketed path (block short-circuits the inner
// execute), and the skills catalogue rendered from the extended
// project context appears in the built request body via the fake
// transport capture (plus its digest fold into the header snapshot).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SkillSummary } from '../../../bridge/shapes/extensions.ts';
import type { CheckpointHook } from '../tools/checkpoints.ts';
import { createCoalescingWriter } from '../../store/coalescingWriter.ts';
import { createHistoriesAdapter, type HistoriesBackend } from '../../store/indexedAdapter.ts';
import type { TaskRecord } from '../../record/schema.ts';
import { createAccountCatalog } from '../../catalog/accountCatalog.ts';
import type { AccountChunkSource, AccountTransport } from './accountTurn.ts';
import { createTaskRunCoordinator, type SendDeps, type SendPorts } from './send.ts';

const enc = new TextEncoder();
function frameSource(obj: unknown): AccountChunkSource {
  return (async function* () { yield enc.encode(`${JSON.stringify(obj)}\n`); })();
}
function fakeBackend(): HistoriesBackend {
  const store = new Map<string, unknown>();
  return {
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}

const demoSkill: SkillSummary = {
  name: 'demo',
  description: 'demo description',
  path: '/work/.redchats/skills/demo/SKILL.md',
  scope: 'project',
  policy: { allowImplicitInvocation: true, modelInvocable: true, userInvocable: true },
};

interface Harness {
  deps: SendDeps;
  bodies: unknown[];
  innerExecutes(): number;
}

function harness(over: {
  skills?: SkillSummary[];
  checkpointHooks?: readonly CheckpointHook[];
  callsOnFirstReply?: { id: string; name: string; arguments: string }[];
} = {}): Harness {
  const bodies: unknown[] = [];
  let innerExecutes = 0;
  let transportCalls = 0;
  const transport: AccountTransport = async (input) => {
    bodies.push(input.body);
    transportCalls += 1;
    if (over.callsOnFirstReply !== undefined && transportCalls === 1) {
      return frameSource({ type: 'complete', text: 'calling', calls: over.callsOnFirstReply });
    }
    return frameSource({ type: 'complete', text: 'done' });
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
    beginRun: async () => ({ runId: 'run-1', root: '/work', mode: 'build', permissions: { stageEdits: true, runChecks: true } }),
    endRun: async () => undefined,
    projectContext: async () => ({
      sources: [{ path: 'AGENTS.md', text: 'be nice', truncated: false }],
      notices: [],
      ...(over.skills !== undefined ? { skills: over.skills, retiredSkills: [] } : {}),
    }),
    toolPorts: {
      prepare: async (id, name) => ({ ticketId: 't-1', callId: id, tool: name, kind: 'read', requirement: 'automatic', needsApproval: false, grantKey: null }),
      execute: async () => {
        innerExecutes += 1;
        return { callId: 'c1', tool: 'read_file', ok: true, output: 'contents', trace: { ticketId: 't-1', kind: 'read', requirement: 'automatic', outcome: 'automatic' } };
      },
    },
  };
  const deps: SendDeps = {
    writer: createCoalescingWriter(createHistoriesAdapter(fakeBackend())),
    scope: { accountId: 'acct-1', root: '/work' },
    catalog,
    ports,
    transport,
    ...(over.checkpointHooks !== undefined ? { checkpointHooks: over.checkpointHooks } : {}),
    getReadiness: () => ({ status: 'ready', error: null }),
    waitForReady: async () => undefined,
    now: () => 5000,
    newId: () => 'turn-new-1',
    synthesiseEnabled: false,
  };
  return { deps, bodies, innerExecutes: () => innerExecutes };
}

function task(): TaskRecord {
  return { id: 't1', modelId: 'm1', turns: [{ role: 'user', content: 'earlier', id: 'u0' }] };
}

async function sendOnce(h: Harness) {
  await h.deps.catalog.refresh();
  const coordinator = createTaskRunCoordinator(h.deps);
  return coordinator.send({ task: task(), text: 'go', mode: 'build', root: '/work', accountId: 'acct-1' });
}

describe('send extensions composition (F17)', () => {
  it('skills catalogue render appears in the built request body and folds the digest', async () => {
    const withSkills = harness({ skills: [demoSkill] });
    const result = await sendOnce(withSkills);
    assert.equal(result.ok, true);
    assert.ok(withSkills.bodies.length >= 1);
    const body = withSkills.bodies[0] as { projectContext?: string };
    const projectContext = body.projectContext;
    if (projectContext === undefined) throw new Error('body carries projectContext');
    assert.ok(projectContext.includes('- demo (project,'), `catalogue line in body: ${projectContext}`);
    assert.ok(projectContext.includes('demo description'));

    const withoutSkills = harness();
    const plain = await sendOnce(withoutSkills);
    assert.equal(plain.ok, true);
    assert.notEqual(
      result.task.headerSnapshot?.promptVersionDigest,
      plain.task.headerSnapshot?.promptVersionDigest,
      'skills digest folds into the prompt-version digest',
    );
  });

  it('checkpoint block short-circuits the inner execute with the verbatim reason', async () => {
    const h = harness({
      checkpointHooks: [() => ({ kind: 'block', reason: 'checkpoint refused this call' })],
      callsOnFirstReply: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.txt"}' }],
    });
    const result = await sendOnce(h);
    assert.equal(result.ok, true);
    assert.equal(h.innerExecutes(), 0, 'inner execute never ran behind the block');
    const toolTurn = result.task.turns.find((t) => t.role === 'tool');
    if (toolTurn === undefined) throw new Error('tool turn present');
    const foundTurn = toolTurn;
    assert.equal(foundTurn.content, 'checkpoint refused this call', 'verbatim reason reaches the transcript');
    assert.equal(foundTurn.failed, true);
  });
});
