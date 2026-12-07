// ACP thread-kind fixtures (D1-8; p6 patterns 1/2/5): kind table x
// feature gate, missing kind defaults native, omitted capability is
// unsupported, unknown updates preserved verbatim in history.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AcpNegotiation } from '../../../bridge/shapes/extensions.ts';
import {
  acpUpdateToTurn,
  agentSupports,
  canSteer,
  featuresForKind,
  parseAcpUpdate,
  threadKindOf,
} from './acpTurn.ts';

describe('thread-kind gating (D1-8)', () => {
  it('kind table x feature gate is exact', () => {
    assert.deepEqual(featuresForKind('native'), {
      steer: true, profiles: true, archive: true, closeOnly: false, history: true,
    });
    assert.deepEqual(featuresForKind('external-acp'), {
      steer: false, profiles: false, archive: true, closeOnly: false, history: true,
    });
    assert.deepEqual(featuresForKind('terminal-pty'), {
      steer: false, profiles: false, archive: false, closeOnly: true, history: false,
    });
    assert.equal(canSteer('native'), true);
    assert.equal(canSteer('external-acp'), false);
  });

  it('missing/invalid kind defaults to native (additive field)', () => {
    assert.equal(threadKindOf({}), 'native');
    assert.equal(threadKindOf({ kind: 'bogus' }), 'native');
    assert.equal(threadKindOf({ kind: 'external-acp' }), 'external-acp');
    assert.equal(threadKindOf({ kind: 'terminal-pty' }), 'terminal-pty');
  });
});

describe('ACP negotiation consumption (D1-8)', () => {
  it('omitted capability is unsupported; offered capability is available', () => {
    const negotiation: AcpNegotiation = {
      protocolVersion: '1',
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true } },
      clientCapabilities: {},
      unsupported: ['promptCapabilities.audio'],
    };
    assert.equal(agentSupports(negotiation, 'loadSession'), true);
    assert.equal(agentSupports(negotiation, 'promptCapabilities.image'), true);
    assert.equal(agentSupports(negotiation, 'promptCapabilities.audio'), false);
    assert.equal(agentSupports(negotiation, 'auth.logout'), false);
  });
});

describe('unknown ACP updates preserved verbatim (D1-8)', () => {
  it('future update kinds round-trip raw into the turn trace', () => {
    const raw = {
      sessionId: 's1',
      update: { sessionUpdate: 'future_widget_update', payload: { deep: [1, 2, { x: 'y' }] } },
    };
    const parsed = parseAcpUpdate(raw);
    assert.equal(parsed.kind, 'future_widget_update');
    const turn = acpUpdateToTurn(parsed);
    assert.equal(turn.role, 'assistant');
    assert.deepEqual(turn.trace?.acpRaw, raw, 'raw payload preserved exactly');
    assert.equal(turn.trace?.acpKind, 'future_widget_update');
  });

  it('message chunks render as assistant text; nested and flat shapes', () => {
    const nested = parseAcpUpdate({
      update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hello' } },
    });
    assert.equal(acpUpdateToTurn(nested).content, 'hello');
    const flat = parseAcpUpdate({
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'flat hi' },
    });
    assert.equal(acpUpdateToTurn(flat).content, 'flat hi');
    const bare = parseAcpUpdate({ nothing: true });
    assert.equal(bare.kind, 'unknown');
    assert.deepEqual(bare.raw, { nothing: true });
  });
});
