// SubmitPlanner matrix (C-09…C-12, C-38…C-45): four outcomes,
// seat swap, IME triple guards, postures, pending buckets,
// detached-echo retirement.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  composerSeat, deliveryClassOf, deriveComposerPosture, derivePendingView,
  DetachedEchoRegistry, guardKey, isInCompositionSwallowWindow,
  planSubmit, restoreAfterFailedSend, submitHint,
  type SubmitInput,
} from './SubmitPlanner.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

function plan(over: Partial<SubmitInput>): ReturnType<typeof planSubmit> {
  return planSubmit({
    posture: 'ready', busy: false, text: 'hello', attachmentCount: 0,
    gesture: 'enter', ...over,
  });
}

describe('planSubmit outcomes (C-09)', () => {
  it('idle Enter/click/accelerated all send', () => {
    assert.equal(plan({}).action, 'send');
    assert.equal(plan({ gesture: 'click' }).action, 'send');
    assert.equal(plan({ gesture: 'accelerated' }).action, 'send');
  });

  it('busy Enter queues; busy accelerated steers at the boundary', () => {
    assert.equal(plan({ busy: true }).action, 'queue');
    assert.equal(plan({ busy: true, gesture: 'accelerated' }).action, 'steer');
    assert.equal(plan({ busy: true, gesture: 'accelerated' }).label, 'Steer at the next step');
  });

  it('slash/! follow-ups take the turn-end class even from steer (C-44)', () => {
    const bang = plan({ busy: true, gesture: 'accelerated', text: '!ls -la' });
    assert.equal(bang.action, 'queue');
    assert.equal(bang.deliveryClass, 'turn-end');
    match_(bang.label, /end of turn/);
    assert.equal(deliveryClassOf('/compact'), 'turn-end');
    assert.equal(deliveryClassOf('plain text'), 'step-boundary');
    assert.equal(deliveryClassOf('  !cmd'), 'turn-end');
  });

  it('interrupt-send is a labelled two-step plan with the C-45 fate', () => {
    const p = plan({ busy: true, gesture: 'interrupt-send' });
    assert.equal(p.action, 'interrupt-send');
    assert.equal(p.label, 'Stop, then send this prompt');
    match_(p.reason ?? '', /parked queue stays parked/);
    match_(p.reason ?? '', /nothing auto-fires/);
  });

  it('empty Enter is a noop; empty click refuses with the reason named', () => {
    assert.equal(plan({ text: '' }).action, 'noop');
    const click = plan({ text: '   ', gesture: 'click' });
    assert.equal(click.action, 'refuse');
    match_(click.reason ?? '', /Write a message or attach/);
  });

  it('files-only empty buffer sends (C-43)', () => {
    assert.equal(plan({ text: '', attachmentCount: 2 }).action, 'send');
    assert.equal(plan({ text: '', attachmentCount: 1, busy: true }).action, 'queue');
  });

  it('intake in flight refuses every gesture with the intake reason (C-43)', () => {
    for (const gesture of ['enter', 'click', 'accelerated'] as const) {
      const p = plan({ intakeInFlight: true, gesture });
      assert.equal(p.action, 'refuse');
      match_(p.reason ?? '', /attachments to finish loading/);
    }
  });

  it('approval-pending, inert, blocked, settling all refuse with reasons', () => {
    match_(plan({ approvalPending: true }).reason ?? '', /pending approval/);
    match_(plan({ posture: 'inert' }).reason ?? '', /Open a folder/);
    match_(plan({ posture: 'blocked' }).reason ?? '', /Choose a model/);
    match_(plan({ posture: 'settling' }).reason ?? '', /settling/);
  });
});

describe('composerSeat + hint (C-10)', () => {
  it('empty busy draft seats Stop; actionable seats Queue with Stop reachable', () => {
    assert.deepEqual(composerSeat({ busy: true, actionable: false }),
      { primary: 'stop', primaryLabel: 'Stop', stopReachable: true });
    assert.deepEqual(composerSeat({ busy: true, actionable: true }),
      { primary: 'queue', primaryLabel: 'Queue', stopReachable: true });
    assert.deepEqual(composerSeat({ busy: false, actionable: true }),
      { primary: 'send', primaryLabel: 'Send', stopReachable: false });
  });

  it('hint names the ! literal rule when the draft starts with ! (C-54a)', () => {
    const hint = submitHint({ busy: false, actionable: true, posture: 'ready', text: '!ls' });
    match_(hint, /literal text, not run as a shell command/);
  });
});

describe('IME guards: all three named guards (C-11)', () => {
  it('composition Enter never submits', () => {
    assert.deepEqual(guardKey({ key: 'Enter', isComposing: true }),
      { allowed: false, reason: 'composition-enter' });
  });

  it('keyCode 229 never submits', () => {
    assert.equal(guardKey({ key: 'Enter', keyCode: 229 }).reason, 'keycode-229');
  });

  it('post-compositionend window swallows the late Enter', () => {
    assert.equal(isInCompositionSwallowWindow(1000, 1020), true);
    assert.equal(isInCompositionSwallowWindow(1000, 1050), false);
    assert.equal(isInCompositionSwallowWindow(null, 1000), false);
    assert.equal(
      guardKey({ key: 'Enter', compositionEndedAtMs: 1000, nowMs: 1010 }).reason,
      'post-compositionend-window');
  });

  it('held Enter repeats and defaultPrevented keys never submit', () => {
    assert.equal(guardKey({ key: 'Enter', repeat: true }).reason, 'held-key-repeat');
    assert.equal(guardKey({ key: 'Enter', defaultPrevented: true }).reason, 'already-handled');
    assert.equal(guardKey({ key: 'Enter' }).allowed, true);
  });
});

describe('deriveComposerPosture (C-38/C-39)', () => {
  it('inert names Open folder and keeps it live; draft text is not a refusal', () => {
    const v = deriveComposerPosture({ hasFolder: false, hasCatalogModel: false, busy: false });
    assert.equal(v.posture, 'inert');
    match_(v.placeholder, /Choose a workspace/);
    assert.deepEqual(v.satisfyingControls, ['open-folder']);
    assert.ok(v.sendDisabledReason !== null && v.sendDisabledReason.length > 0);
  });

  it('blocked keeps model seat + Refresh live with the reason inline', () => {
    const v = deriveComposerPosture({ hasFolder: true, hasCatalogModel: false, busy: false });
    assert.equal(v.posture, 'blocked');
    assert.deepEqual(v.satisfyingControls, ['model-seat', 'refresh-models']);
    match_(v.sendDisabledReason ?? '', /No model is available/);
  });

  it('settling hides unless the summary proves blank (C-39b)', () => {
    assert.equal(deriveComposerPosture({
      hasFolder: true, hasCatalogModel: true, busy: false, settling: true,
    }).posture, 'settling');
    assert.equal(deriveComposerPosture({
      hasFolder: true, hasCatalogModel: true, busy: false,
      settling: true, blankProven: true,
    }).posture, 'ready');
  });

  it('retrying names cause class, attempt x/y and countdown (C-39c)', () => {
    const v = deriveComposerPosture({
      hasFolder: true, hasCatalogModel: true, busy: true,
      retrying: { causeClass: 'network', attempt: 2, maxAttempts: 3, countdownLabel: 'retrying in 4s' },
    });
    assert.equal(v.posture, 'retrying');
    match_(v.retryLabel ?? '', /network/);
    match_(v.retryLabel ?? '', /attempt 2\/3/);
    match_(v.retryLabel ?? '', /4s/);
  });

  it('ready and busy carry no disabled reason', () => {
    assert.equal(deriveComposerPosture({
      hasFolder: true, hasCatalogModel: true, busy: false,
    }).sendDisabledReason, null);
    assert.equal(deriveComposerPosture({
      hasFolder: true, hasCatalogModel: true, busy: true,
    }).posture, 'busy');
  });
});

describe('derivePendingView buckets (C-12/C-44)', () => {
  it('running queue labels before the next step; after Stop, when you continue', () => {
    assert.equal(derivePendingView({ text: 'x', busy: true }).label,
      'Queued — before the next model step');
    assert.equal(derivePendingView({ text: 'x', busy: false }).label, 'When you continue');
  });

  it('steer window open → steering; closed → rejected-to-end-of-turn', () => {
    const open = derivePendingView({ text: 'x', busy: true, gesture: 'steer', steerWindowOpen: true });
    assert.equal(open.bucket, 'steering');
    match_(open.label, /Steering/);
    const closed = derivePendingView({ text: 'x', busy: true, gesture: 'steer', steerWindowOpen: false });
    assert.equal(closed.bucket, 'rejected-to-end-of-turn');
    assert.equal(closed.label, 'Submitted at end of turn');
    const nextTurn = derivePendingView({
      text: 'x', busy: true, gesture: 'steer', deliveryPhase: 'nextTurn',
    });
    assert.equal(nextTurn.bucket, 'rejected-to-end-of-turn');
  });

  it('prefix follow-ups carry the turn-end label and side-question mark', () => {
    const side = derivePendingView({ text: '/btw what?', busy: true, gesture: 'steer' });
    assert.equal(side.bucket, 'rejected-to-end-of-turn');
    assert.equal(side.sideQuestion, true);
    assert.equal(side.label, 'Side question — Submitted at end of turn');
    const bang = derivePendingView({ text: '!ls', busy: true });
    assert.equal(bang.deliveryClass, 'turn-end');
    assert.equal(bang.label, 'Submitted at end of turn');
  });
});

describe('detached echo + failed-send restore (C-40/B9)', () => {
  it('retires atomically on the same rpcId only', () => {
    const reg = new DetachedEchoRegistry<string>();
    reg.register('rpc-1', { text: 'hello', attachments: ['a'] });
    assert.equal(reg.has('rpc-1'), true);
    assert.equal(reg.retireOnDurable('rpc-other'), false);
    assert.equal(reg.size, 1);
    assert.equal(reg.retireOnDurable('rpc-1'), true);
    assert.equal(reg.size, 0);
  });

  it('failure removes the echo (no phantom) and restores draft+attachments', () => {
    const reg = new DetachedEchoRegistry<string>();
    reg.register('rpc-2', { text: 'draft', attachments: ['img1', 'img2'] });
    const snap = reg.fail('rpc-2');
    assert.ok(snap !== null);
    assert.equal(reg.size, 0);
    const restored = restoreAfterFailedSend(snap!, 'admission refused');
    assert.equal(restored.text, 'draft');
    assert.deepEqual(restored.attachments, ['img1', 'img2']);
    match_(restored.notice, /admission refused/);
    match_(restored.notice, /restored/);
  });
});
