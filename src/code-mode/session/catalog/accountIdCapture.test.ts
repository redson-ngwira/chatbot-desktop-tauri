// Account-id capture reducers (pure): /api/session payload shapes
// (`user.id`, optionally under `session`) and account-changed event
// details (string / id-bearing object / detail-less).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  accountIdAfterChangedEvent, accountIdAfterSessionPayload,
  accountIdFromChangedEvent, accountIdFromSessionPayload,
} from './accountCatalog.ts';

describe('accountIdFromSessionPayload', () => {
  it('reads user.id at top level and under session', () => {
    assert.equal(accountIdFromSessionPayload({ user: { id: 'u1' } }), 'u1');
    assert.equal(accountIdFromSessionPayload({ session: { user: { id: 'u2' } } }), 'u2');
  });
  it('signed-out and malformed payloads yield null', () => {
    assert.equal(accountIdFromSessionPayload({ user: null }), null);
    assert.equal(accountIdFromSessionPayload({ models: [] }), null);
    assert.equal(accountIdFromSessionPayload(null), null);
    assert.equal(accountIdFromSessionPayload({ user: { id: '' } }), null);
    assert.equal(accountIdFromSessionPayload('u1'), null);
  });
});

describe('account capture reducers', () => {
  it('authoritative payload sets and clears (sign-out)', () => {
    assert.equal(accountIdAfterSessionPayload(null, { user: { id: 'u1' } }), 'u1');
    assert.equal(accountIdAfterSessionPayload('u1', { user: null }), null);
  });
  it('non-authoritative payload keeps current', () => {
    assert.equal(accountIdAfterSessionPayload('u1', { models: [] }), 'u1');
    assert.equal(accountIdAfterSessionPayload('u1', null), 'u1');
    assert.equal(accountIdAfterSessionPayload(null, undefined), null);
  });
  it('event detail: string / accountId / user.id win; detail-less keeps current', () => {
    assert.equal(accountIdFromChangedEvent('u9'), 'u9');
    assert.equal(accountIdFromChangedEvent({ accountId: 'u8' }), 'u8');
    assert.equal(accountIdFromChangedEvent({ user: { id: 'u7' } }), 'u7');
    assert.equal(accountIdFromChangedEvent(undefined), null);
    assert.equal(accountIdAfterChangedEvent('u1', undefined), 'u1');
    assert.equal(accountIdAfterChangedEvent('u1', { accountId: 'u2' }), 'u2');
  });
});
