// Plan port pass-through over a fake invoker (no live host): exact
// command names, camelCase args, and null-plan propagation.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentPlanGet, agentPlanSave } from './plan.ts';
import type { AgentPlan } from './plan.ts';

interface Call { command: string; args?: Record<string, unknown> }

function recorder(result: unknown) {
  const calls: Call[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    return result as T;
  };
  return { calls, invoke };
}

describe('plan port pass-through', () => {
  it('agent_plan_get forwards sessionId and returns the saved plan', async () => {
    const plan: AgentPlan = { sessionId: 's1', title: 'T', markdown: '# Hi', updatedAt: '2026-12-08T00:00:00Z' };
    const { calls, invoke } = recorder(plan);
    assert.deepEqual(await agentPlanGet({ sessionId: 's1' }, invoke), plan);
    assert.deepEqual(calls, [{ command: 'agent_plan_get', args: { sessionId: 's1' } }]);
  });

  it('agent_plan_get propagates a null (no saved plan yet)', async () => {
    const { invoke } = recorder(null);
    assert.equal(await agentPlanGet({ sessionId: 's1' }, invoke), null);
  });

  it('agent_plan_save forwards sessionId/title/markdown and returns the stored plan', async () => {
    const plan: AgentPlan = { sessionId: 's1', title: 'T', markdown: '## Body', updatedAt: 'now' };
    const { calls, invoke } = recorder(plan);
    assert.deepEqual(
      await agentPlanSave({ sessionId: 's1', title: 'T', markdown: '## Body' }, invoke), plan,
    );
    assert.deepEqual(calls, [{
      command: 'agent_plan_save',
      args: { sessionId: 's1', title: 'T', markdown: '## Body' },
    }]);
  });
});
