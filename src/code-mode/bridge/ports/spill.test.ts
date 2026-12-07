// B-U4 spill port golden: one command string, locator argument only.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { codeReadSpill } from './spill.ts';

describe('codeReadSpill (B-U4)', () => {
  it('invokes code_read_spill with {locator} and returns the read result', async () => {
    const calls: { command: string; args?: Record<string, unknown> }[] = [];
    const fakeInvoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push({ command, args });
      return { locator: 'loc-9', text: 'whole output', bytes: 12 } as T;
    };
    const result = await codeReadSpill('loc-9', fakeInvoke);
    assert.deepEqual(calls, [{ command: 'code_read_spill', args: { locator: 'loc-9' } }]);
    assert.deepEqual(result, { locator: 'loc-9', text: 'whole output', bytes: 12 });
  });
});
