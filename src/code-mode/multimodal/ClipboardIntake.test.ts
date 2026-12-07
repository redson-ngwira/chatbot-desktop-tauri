// Clipboard intake + tray model (M-04…M-10/M-21/M-22): DataTransfer
// first, host seam only inside the gesture, spoken busy refusal,
// dedupe, replace-by-validation, batch summary, cap lifecycle.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BUSY_INTAKE_MESSAGE,
  admitIntake,
  buildBatchSummary,
  extractDataTransferFiles,
  intakeFromTransfer,
  progressFromBytes,
  progressLabel,
  replaceTrayItem,
  type IntakeCandidate,
} from './ClipboardIntake.ts';
import {
  MAX_CONTEXT_FILES,
  cancelItem,
  capLine,
  canMoveEarlier,
  canMoveLater,
  dismissItem,
  hiddenCount,
  includedCount,
  isReading,
  moveItem,
  removeItem,
  remainingSlots,
  retryItem,
  type TrayItem,
} from './trayModel.ts';

const cand = (over: Partial<IntakeCandidate> = {}): IntakeCandidate => ({
  name: 'a.png', mime: 'image/png', sizeBytes: 100, lastModified: 7, ...over,
});
const ready = (id: string, name = `${id}.png`): TrayItem => ({
  id, name, grammar: 'upload', kind: 'image', state: 'ready',
});

describe('DataTransfer-first intake (M-04)', () => {
  it('files win and the host seam is never called', async () => {
    let calls = 0;
    const result = await intakeFromTransfer(
      { files: [cand()] },
      async () => { calls += 1; return [cand({ name: 'host.png' })]; },
    );
    assert.equal(result.source, 'data-transfer');
    assert.equal(result.files[0].name, 'a.png');
    assert.equal(calls, 0);
  });

  it('items fallback, then host seam only when both are empty', async () => {
    const viaItems = extractDataTransferFiles({
      items: [
        { kind: 'text', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'image/png', getAsFile: () => cand({ name: 'item.png' }) },
      ],
    });
    assert.equal(viaItems[0].name, 'item.png');
    let calls = 0;
    const hosted = await intakeFromTransfer({}, async () => {
      calls += 1;
      return [cand({ name: 'host.png' })];
    });
    assert.equal(hosted.source, 'host-seam');
    assert.equal(calls, 1);
    assert.equal((await intakeFromTransfer({})).source, 'none');
  });
});

describe('admitIntake (M-05/M-09/M-10/M-11)', () => {
  it('busy paste refuses audibly and attaches nothing', () => {
    const result = admitIntake([], [cand()], { busy: true });
    assert.ok(BUSY_INTAKE_MESSAGE.startsWith('Wait for the current response'));
    assert.equal(result.items.length, 0);
    assert.equal(result.outcomes[0].status, 'refused-busy');
    assert.equal(result.summary, BUSY_INTAKE_MESSAGE);
  });

  it('dedupe uses name+size+lastModified with “already attached” wording', () => {
    const first = admitIntake([], [cand()], { busy: false });
    const second = admitIntake(first.items, [cand()], {
      busy: false, existingKeys: ['a.png\u0000100\u00007'],
    });
    assert.equal(second.outcomes[0].status, 'refused-duplicate');
    assert.ok(second.outcomes[0].reason?.includes('already attached'));
    assert.equal(second.items.length, 1);
  });

  it('mixed batch: summary names every outcome, valid files attach', () => {
    const result = admitIntake([], [
      cand({ name: 'keep.png' }),
      cand({ name: 'scan.tiff', mime: 'image/tiff', sizeBytes: 5 }),
      cand({ name: 'clip.mov', mime: 'video/quicktime', sizeBytes: 5 }),
      cand({ name: 'big.png', sizeBytes: 6 * 1024 * 1024 }),
    ], { busy: false, enforceUnknownCeilings: true });
    assert.equal(result.items.length, 1);
    assert.ok(result.summary.includes('1 added'));
    assert.ok(result.summary.includes('scan.tiff'));
    assert.ok(result.summary.includes('pipeline unavailable'));
    assert.ok(result.summary.includes('big.png'));
  });

  it('whole-batch count overflow rejects everything, existing untouched', () => {
    const existing = [ready('1'), ready('2'), ready('3')];
    const result = admitIntake(existing, [cand({ name: 'x.png' }), cand({ name: 'y.png' })], { busy: false });
    assert.equal(result.batchRejected !== undefined, true);
    assert.deepEqual(result.items, existing);
    assert.equal(result.summary, result.batchRejected);
  });

  it('unsupported HEIC refusal names the conversion remedy', () => {
    const result = admitIntake([], [cand({ name: 'p.heic', mime: 'image/heic' })], { busy: false });
    assert.equal(result.outcomes[0].status, 'refused-unsupported');
    assert.ok(result.outcomes[0].reason?.includes('PNG'));
  });

  it('summary helper: successes announced, refusals named', () => {
    assert.equal(
      buildBatchSummary([
        { name: 'a.png', status: 'added' },
        { name: 'b.tiff', status: 'refused-unsupported' },
      ]),
      '1 added · `b.tiff` unsupported',
    );
  });
});

describe('replace-by-validation (M-07)', () => {
  it('invalid replacement keeps the original in its slot', () => {
    const existing = [ready('1'), ready('2')];
    const result = replaceTrayItem(existing, '2', cand({ name: 'new.png' }), false);
    assert.equal(result.replaced, false);
    assert.equal(result.items[1].name, '2.png');
  });

  it('valid replacement swaps the same slot, order unchanged', () => {
    const existing = [ready('1'), ready('2')];
    const result = replaceTrayItem(existing, '1', cand({ name: 'new.png', sizeBytes: 9 }), true);
    assert.equal(result.replaced, true);
    assert.equal(result.items[0].name, 'new.png');
    assert.equal(result.items[1].id, '2');
    assert.equal(result.items.length, 2);
  });
});

describe('progress honesty (M-08)', () => {
  it('real percent only from real byte callbacks', () => {
    assert.deepEqual(progressFromBytes(50, 200), { kind: 'percent', percent: 25 });
    assert.equal(progressLabel(progressFromBytes(50, 200)), '25%');
  });

  it('missing totals are explicitly indeterminate, never time-faked', () => {
    assert.deepEqual(progressFromBytes(50, null), { kind: 'indeterminate' });
    assert.deepEqual(progressFromBytes(null, 200), { kind: 'indeterminate' });
    assert.equal(progressLabel({ kind: 'indeterminate' }), 'Working…');
  });
});

describe('tray lifecycle + caps (M-21/M-22)', () => {
  it('cap constant, included wording, remaining count', () => {
    assert.equal(MAX_CONTEXT_FILES, 4);
    const items = [ready('1'), ready('2'), ready('3'), ready('4')];
    assert.equal(capLine(items), '4 of 4 included');
    assert.equal(remainingSlots(items), 0);
    assert.equal(remainingSlots(items.slice(0, 2)), 2);
  });

  it('cancel persists, retry re-admits, dismiss removes, remove frees', () => {
    const uploading: TrayItem = { ...ready('1'), state: 'uploading' };
    const cancelled = cancelItem([uploading], '1');
    assert.equal(cancelled.length, 1);
    assert.equal(cancelled[0].state, 'cancelled');
    assert.equal(includedCount(cancelled), 0);
    const retried = retryItem(cancelled, '1');
    assert.equal(retried[0].state, 'queued');
    assert.equal(retried[0].readmissionRequired, true);
    assert.equal(dismissItem(cancelled, '1').length, 0);
    assert.equal(dismissItem([uploading], '1').length, 1);
    assert.equal(removeItem(cancelled, '1').length, 0);
  });

  it('reorder ends are disabled/no-op; hidden overflow counts', () => {
    const items = [ready('1'), ready('2'), ready('3'), ready('4'), ready('5')];
    assert.equal(canMoveEarlier(items, '1'), false);
    assert.equal(canMoveLater(items, '5'), false);
    assert.equal(moveItem(items, '1', 'earlier')[0].id, '1');
    assert.equal(moveItem(items, '1', 'later')[1].id, '1');
    assert.equal(hiddenCount(items, 3), 2);
  });

  it('reading publish: in-flight items block send (M-22)', () => {
    assert.equal(isReading([{ ...ready('1'), state: 'uploading' }]), true);
    assert.equal(isReading([{ ...ready('1'), state: 'transcribing' }]), true);
    assert.equal(isReading([ready('1')]), false);
  });
});
