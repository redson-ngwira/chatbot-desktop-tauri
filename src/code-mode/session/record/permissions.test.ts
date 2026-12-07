// Permissions record home (additive): absent = host default,
// tolerant validation, copy-on-read helper.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { permissionsOf, validateTaskRecord, type TaskRecord } from './schema.ts';

function task(over: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', turns: [{ role: 'user', content: 'hi' }], ...over };
}

describe('permissionsOf', () => {
  it('absent returns undefined (host default)', () => {
    assert.equal(permissionsOf(task()), undefined);
  });
  it('present returns a copy of both toggles', () => {
    const t = task({ permissions: { stageEdits: false, runChecks: true } });
    const got = permissionsOf(t);
    assert.deepEqual(got, { stageEdits: false, runChecks: true });
    assert.notEqual(got, t.permissions);
  });
  it('malformed returns undefined, never throws', () => {
    assert.equal(permissionsOf(task({ permissions: { stageEdits: 'yes' } as unknown as TaskRecord['permissions'] })), undefined);
    assert.equal(permissionsOf({ ...task(), permissions: 'nope' as unknown as TaskRecord['permissions'] }), undefined);
  });
  it('validation tolerates absent and preserves present permissions', () => {
    const absent = validateTaskRecord({ id: 'a', turns: [{ role: 'user', content: 'x' }] });
    assert.equal(absent.task?.permissions, undefined);
    const present = validateTaskRecord({
      id: 'b', turns: [{ role: 'user', content: 'x' }],
      permissions: { stageEdits: true, runChecks: false },
    });
    assert.deepEqual(present.task?.permissions, { stageEdits: true, runChecks: false });
    assert.deepEqual(permissionsOf(present.task as TaskRecord), { stageEdits: true, runChecks: false });
  });
});
