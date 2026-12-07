// Pure F22 mount logic (A-21c): zip eligibility from stored texts,
// preview-tab wiring, preview-panel states, line-suggest passthrough.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deriveBundleFiles, type BundleFileRef } from './bundleModel.ts';
import {
  bundleDownloadNote, bundlePreviewFor, bundlePreviewNote, bundlePreviewTabs,
  bundleZipEntries, downloadAllEligible, nextPreviewTabId, resolveActivePreviewId,
  suggestPassthrough, type BundleSuggestFn,
} from './bundleMountModel.ts';

const assertMatch = (value: string, pattern: RegExp) => assert.ok(pattern.test(value));

function file(partial: Partial<BundleFileRef>): BundleFileRef {
  return { id: 'f1', path: 'src/a.ts', before: 'one\ntwo\n', after: 'one\nTWO\n', ...partial };
}

describe('bundle zip entries (A-21c Download all)', () => {
  it('takes stored after-texts verbatim, in input order', () => {
    const derived = deriveBundleFiles([
      file({ id: '1', path: 'b.ts', after: 'bee\n' }),
      file({ id: '2', path: 'a.ts', after: 'aye\n' }),
    ]);
    assert.deepEqual(bundleZipEntries(derived), [
      { name: 'b.ts', content: 'bee\n' },
      { name: 'a.ts', content: 'aye\n' },
    ]);
  });

  it('eligibility is >1 entry (single-file and empty bundles get no zip)', () => {
    const one = bundleZipEntries(deriveBundleFiles([file({})]));
    const two = bundleZipEntries(deriveBundleFiles([file({}), file({ id: '2', path: 'src/b.ts' })]));
    assert.equal(downloadAllEligible(one), false);
    assert.equal(downloadAllEligible(two), true);
    assert.equal(downloadAllEligible([]), false);
  });

  it('excludes deleted, binary/untracked named rows, and preparing/failed rows', () => {
    const derived = deriveBundleFiles([
      file({ id: 'keep', path: 'keep.ts' }),
      file({ id: 'del', path: 'gone.ts', before: 'x\n', after: null }),
      file({ id: 'bin', path: 'img.png', before: 'a\0b', after: 'a\0c' }),
      file({ id: 'untr', path: 'gen.bin', before: null, after: 'raw', untracked: true }),
      file({ id: 'prep', path: 'prep.ts', generationState: 'preparing' }),
      file({ id: 'fail', path: 'fail.ts', generationState: 'failed' }),
    ]);
    assert.deepEqual(bundleZipEntries(derived).map((e) => e.name), ['keep.ts']);
  });

  it('download note names the exclusion, or the missing second text file', () => {
    const mixed = deriveBundleFiles([
      file({ id: '1', path: 'a.ts' }), file({ id: '2', path: 'b.ts' }),
      file({ id: '3', path: 'gone.ts', before: 'x\n', after: null }),
    ]);
    assertMatch(bundleDownloadNote(mixed, bundleZipEntries(mixed)) ?? '', /excluded/);
    const thin = deriveBundleFiles([
      file({ id: '1', path: 'a.ts' }),
      file({ id: '2', path: 'gone.ts', before: 'x\n', after: null }),
    ]);
    assertMatch(bundleDownloadNote(thin, bundleZipEntries(thin)) ?? '', /fewer than two/);
    const full = deriveBundleFiles([file({}), file({ id: '2', path: 'b.ts' })]);
    assert.equal(bundleDownloadNote(full, bundleZipEntries(full)), null);
    assert.equal(bundleDownloadNote(deriveBundleFiles([file({})]), bundleZipEntries(deriveBundleFiles([file({})]))), null);
  });
});

describe('preview tab wiring (controlled FilePreviewTabs)', () => {
  const tabs = bundlePreviewTabs(deriveBundleFiles([
    file({ id: 'a', path: 'src/a.ts' }),
    file({ id: 'b', path: 'src/b.ts' }),
    file({ id: 'c', path: 'src/c.ts' }),
  ]));

  it('maps derived rows to id/name tabs in order', () => {
    assert.deepEqual(tabs, [
      { id: 'a', name: 'src/a.ts' },
      { id: 'b', name: 'src/b.ts' },
      { id: 'c', name: 'src/c.ts' },
    ]);
  });

  it('resolves active to the selection, else the first tab; empty yields undefined', () => {
    assert.equal(resolveActivePreviewId(tabs, 'b'), 'b');
    assert.equal(resolveActivePreviewId(tabs, undefined), 'a');
    assert.equal(resolveActivePreviewId(tabs, 'stale-id'), 'a');
    assert.equal(resolveActivePreviewId([], 'a'), undefined);
  });

  it('next id wraps on Arrow keys and jumps on Home/End (previewTabNextIndex semantics)', () => {
    assert.equal(nextPreviewTabId('ArrowRight', tabs, 'a'), 'b');
    assert.equal(nextPreviewTabId('ArrowRight', tabs, 'c'), 'a');
    assert.equal(nextPreviewTabId('ArrowLeft', tabs, 'a'), 'c');
    assert.equal(nextPreviewTabId('ArrowLeft', tabs, 'c'), 'b');
    assert.equal(nextPreviewTabId('Home', tabs, 'c'), 'a');
    assert.equal(nextPreviewTabId('End', tabs, 'a'), 'c');
    assert.equal(nextPreviewTabId('Enter', tabs, 'a'), undefined);
    assert.equal(nextPreviewTabId('ArrowDown', tabs, 'a'), undefined);
    assert.equal(nextPreviewTabId('ArrowRight', [], 'a'), undefined);
    assert.equal(nextPreviewTabId('ArrowRight', tabs, 'unknown'), 'a');
    assert.equal(nextPreviewTabId('ArrowLeft', tabs, 'unknown'), 'c');
  });
});

describe('preview panel states', () => {
  it('source only when resulting text is stored and the diff is not cleared', () => {
    const [edited] = deriveBundleFiles([file({})]);
    assert.deepEqual(bundlePreviewFor(edited!, false), { state: 'source', text: 'one\nTWO\n' });
    assert.equal(bundlePreviewFor(edited!, true).state, 'inexact');
    assert.equal(bundlePreviewNote(bundlePreviewFor(edited!, false)), null);
    assertMatch(bundlePreviewNote(bundlePreviewFor(edited!, true))?.text ?? '', /cleared/);
  });

  it('deleted, named-row, preparing and failed rows get honest notes, never a fake source', () => {
    const [deleted] = deriveBundleFiles([file({ before: 'x\n', after: null })]);
    assert.equal(bundlePreviewFor(deleted!, false).state, 'deleted');
    assertMatch(bundlePreviewNote(bundlePreviewFor(deleted!, false))?.text ?? '', /Deleted file/);
    const [binary] = deriveBundleFiles([file({ path: 'img.png', before: 'a\0b', after: 'a\0c' })]);
    const binaryPreview = bundlePreviewFor(binary!, false);
    assert.deepEqual(binaryPreview, { state: 'named-row', kindLabel: 'binary' });
    assertMatch(bundlePreviewNote(binaryPreview)?.text ?? '', /no text preview is faked/);
    const [preparing] = deriveBundleFiles([file({ generationState: 'preparing' })]);
    assert.equal(bundlePreviewNote(bundlePreviewFor(preparing!, false))?.text, 'Preparing a downloadable file…');
    const [failed] = deriveBundleFiles([file({ generationState: 'failed' })]);
    const failedNote = bundlePreviewNote(bundlePreviewFor(failed!, false));
    assert.equal(failedNote?.tone, 'alert');
    assertMatch(failedNote?.text ?? '', /did not finish/);
  });
});

describe('line-suggest passthrough (renderer owns the ≤1500-line guard)', () => {
  const onSuggest: BundleSuggestFn = () => undefined;

  it('passes the host seam through only for a source preview', () => {
    const [edited] = deriveBundleFiles([file({})]);
    const [deleted] = deriveBundleFiles([file({ before: 'x\n', after: null })]);
    assert.equal(suggestPassthrough(bundlePreviewFor(edited!, false), onSuggest), onSuggest);
    assert.equal(suggestPassthrough(bundlePreviewFor(edited!, false), undefined), undefined);
    assert.equal(suggestPassthrough(bundlePreviewFor(deleted!, false), onSuggest), undefined);
    assert.equal(suggestPassthrough(bundlePreviewFor(edited!, true), onSuggest), undefined);
  });

  it('does not re-implement the line bound — long sources still pass through', () => {
    const long = Array.from({ length: 2000 }, (_, i) => `line ${i + 1}`).join('\n');
    const [big] = deriveBundleFiles([file({ after: long })]);
    assert.equal(bundlePreviewFor(big!, false).state, 'source');
    assert.equal(suggestPassthrough(bundlePreviewFor(big!, false), onSuggest), onSuggest);
  });
});
