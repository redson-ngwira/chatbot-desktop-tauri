import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  agentCheckpointDelete,
  agentCheckpointList,
  agentCheckpointRestore,
  agentCheckpointSnapshot,
} from './checkpoints.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[]) {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    return { id: 'checkpoint-1-ab', path: 'a.py', sha256: 'beef', sizeBytes: 12, created: 'unix-1' } as T;
  };
}

describe('checkpoint ports', () => {
  it('invoke the host commands with the frozen arg names', async () => {
    const calls: Call[] = [];
    const invoke = fakeInvoke(calls);
    await agentCheckpointSnapshot({ root: '/proj', path: 'a.py' }, invoke);
    await agentCheckpointRestore({ root: '/proj', id: 'checkpoint-1-ab' }, invoke);
    await agentCheckpointDelete({ root: '/proj', id: 'checkpoint-1-ab' }, invoke);
    await agentCheckpointList({ root: '/proj' }, invoke);
    assert.deepEqual(calls, [
      { command: 'agent_checkpoint_snapshot', args: { root: '/proj', path: 'a.py' } },
      { command: 'agent_checkpoint_restore', args: { root: '/proj', id: 'checkpoint-1-ab' } },
      { command: 'agent_checkpoint_delete', args: { root: '/proj', id: 'checkpoint-1-ab' } },
      { command: 'agent_checkpoint_list', args: { root: '/proj' } },
    ]);
  });
});
