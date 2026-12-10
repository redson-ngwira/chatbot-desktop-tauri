import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deleteCheckpoint, loadCheckpoints, restoreCheckpoint } from './checkpointHost.ts';

interface Call { command: string; args?: Record<string, unknown> }

function fakeInvoke(calls: Call[], root = '/proj') {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    if (command === 'code_root' || command === 'agent_current_dir') return root as T;
    if (command === 'agent_checkpoint_list') {
      return [{ id: 'checkpoint-1-ab', path: 'a.py', sha256: 'beef', sizeBytes: 12, created: 'unix-1' }] as T;
    }
    if (command === 'agent_checkpoint_delete') return true as T;
    return { id: 'checkpoint-1-ab', path: 'a.py', sha256: 'beef', sizeBytes: 12, created: 'unix-1' } as T;
  };
}

describe('checkpointHost', () => {
  it('lists checkpoints through the host command', async () => {
    const calls: Call[] = [];
    const list = await loadCheckpoints(fakeInvoke(calls));
    assert.equal(list.length, 1);
    assert.equal(list[0]?.path, 'a.py');
    assert.deepEqual(calls.at(-1), { command: 'agent_checkpoint_list', args: { root: '/proj' } });
  });

  it('restores under the resolved workspace root', async () => {
    const calls: Call[] = [];
    const restored = await restoreCheckpoint('checkpoint-1-ab', fakeInvoke(calls));
    assert.equal(restored.id, 'checkpoint-1-ab');
    assert.ok(calls.some((c) => c.command === 'agent_checkpoint_restore'
      && c.args?.root === '/proj' && c.args?.id === 'checkpoint-1-ab'));
  });

  it('deletes by id under the resolved workspace root', async () => {
    const calls: Call[] = [];
    assert.equal(await deleteCheckpoint('checkpoint-1-ab', fakeInvoke(calls)), true);
    assert.deepEqual(calls.at(-1), { command: 'agent_checkpoint_delete', args: { root: '/proj', id: 'checkpoint-1-ab' } });
  });
});
