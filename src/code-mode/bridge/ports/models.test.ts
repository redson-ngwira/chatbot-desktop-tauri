// agent_models port: command name passes through, result untouched,
// host rejections propagate (no fabricated fallback list).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentModels, modelLabels } from './models.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function recorder(result: unknown = null): {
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

describe('agent_models port pass-through', () => {
  it('invokes agent_models with no host args and returns the list untouched', async () => {
    const models = [
      { id: 'model-a', label: 'Model A', facts: 'fast' },
      { id: 'model-b', label: 'Model B', unavailable: 'not configured' },
    ];
    const { calls, invoke } = recorder(models);
    const result = await agentModels(invoke);
    assert.deepEqual(result, models);
    assert.deepEqual(calls, [{ command: 'agent_models', args: {} }]);
  });

  it('propagates host rejections unchanged', async () => {
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('models host unavailable');
    };
    let message = '';
    try {
      await agentModels(failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'models host unavailable');
  });
});

describe('modelLabels', () => {
  it('uses label with id fallback and de-duplicates', () => {
    assert.deepEqual(modelLabels([
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: '' },
      { id: 'a2', label: 'Alpha' },
    ]), ['Alpha', 'b']);
    assert.deepEqual(modelLabels([]), []);
  });
});
