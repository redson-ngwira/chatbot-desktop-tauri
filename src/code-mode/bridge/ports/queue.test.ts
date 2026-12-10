// Fixtures for the follow-up queue port: command names and camelCase
// args pass through unchanged; host rejections propagate so callers
// can surface them via bridge/faults (never raw prose as user text).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agentDequeueQueued, agentQueueMessage, agentQueuedMessages } from './queue.ts';

interface Call {
  command: string;
  args: Record<string, unknown>;
}

/** Fake invoker recording (command, camelCase args); returns `result`. */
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

describe('queue port pass-through (agent_queue_message / agent_queued_messages)', () => {
  it('queue forwards {sessionId,text} and returns the new queue length', async () => {
    const { calls, invoke } = recorder(2);
    const length = await agentQueueMessage({ sessionId: 's1', text: 'follow up' }, invoke);
    assert.equal(length, 2);
    assert.deepEqual(calls, [{
      command: 'agent_queue_message', args: { sessionId: 's1', text: 'follow up' },
    }]);
  });

  it('list forwards {sessionId} and returns the queued texts untouched', async () => {
    const queued = ['first follow-up', 'second follow-up'];
    const { calls, invoke } = recorder(queued);
    const result = await agentQueuedMessages({ sessionId: 's1' }, invoke);
    assert.deepEqual(result, queued);
    assert.deepEqual(calls, [{ command: 'agent_queued_messages', args: { sessionId: 's1' } }]);
  });

  it('dequeue forwards {sessionId,index} and returns the remaining queue', async () => {
    const { calls, invoke } = recorder(['still queued']);
    const remaining = await agentDequeueQueued({ sessionId: 's1', index: 0 }, invoke);
    assert.deepEqual(remaining, ['still queued']);
    assert.deepEqual(calls, [{ command: 'agent_dequeue_queued', args: { sessionId: 's1', index: 0 } }]);
  });

  it('propagates host rejections unchanged from both wrappers', async () => {
    // Ambient node:assert types have no `rejects`; catch by hand.
    const failing = async <T>(_command: string, _args?: Record<string, unknown>): Promise<T> => {
      throw new Error('follow-up queue is full (16 messages max)');
    };
    const messageOf = async (run: () => Promise<unknown>): Promise<string> => {
      try {
        await run();
        return '';
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    assert.equal(
      await messageOf(() => agentQueueMessage({ sessionId: 's1', text: 'x' }, failing)),
      'follow-up queue is full (16 messages max)',
    );
    assert.equal(
      await messageOf(() => agentQueuedMessages({ sessionId: 's1' }, failing)),
      'follow-up queue is full (16 messages max)',
    );
  });
});
