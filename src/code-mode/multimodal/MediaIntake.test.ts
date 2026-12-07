// F22-sequenced halves (M-17/M-18/M-20, B10/B11 client states):
// folder model counts, outside-root refusal, explicit transcript
// insert, unavailable-by-catalogue chips with no fabricated data.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FOLDER_DROP_GUIDANCE,
  PIPELINE_BLOCKED_LABEL,
  audioStateLabel,
  expandFolder,
  folderExpansionLabel,
  insertTranscriptAtCaret,
  unavailablePipelineState,
  videoPlanLabel,
} from './MediaIntake.ts';

describe('folder-drop model (M-18, F22 branch pending)', () => {
  it('folder chip counts as 1 context path; ≤100 listed, totals named', () => {
    const expansion = expandFolder({ totalEntries: 312, insideProjectRoot: true });
    assert.equal(expansion.status, 'modelled-f22-branch-pending');
    if (expansion.status === 'modelled-f22-branch-pending') {
      assert.equal(expansion.listed, 100);
      assert.equal(expansion.total, 312);
      assert.equal(expansion.excluded, 212);
      assert.equal(expansion.countsAsContextPath, 1);
      assert.ok(folderExpansionLabel(expansion).includes('100 listed of 312'));
    }
  });

  it('outside-root folder refuses with the project-root gesture named', () => {
    const expansion = expandFolder({ totalEntries: 3, insideProjectRoot: false });
    assert.equal(expansion.status, 'refused-outside-root');
    assert.ok(folderExpansionLabel(expansion).includes('project-root gesture'));
    assert.ok(FOLDER_DROP_GUIDANCE.startsWith('Drop individual files'));
  });
});

describe('audio/video transcript-first (M-20/B11)', () => {
  it('insert appends at the caret only as an explicit action', () => {
    const inserted = insertTranscriptAtCaret('Hello  world', 6, 6, 'transcript ');
    assert.equal(inserted.text, 'Hello transcript  world');
    assert.equal(inserted.caret, 17);
    const replaced = insertTranscriptAtCaret('Hello draft', 6, 11, 'kept');
    assert.equal(replaced.text, 'Hello kept');
  });

  it('state labels never claim a finished pipeline silently', () => {
    assert.equal(audioStateLabel('transcribing'), 'Transcribing');
    assert.ok(audioStateLabel('ready-to-insert').includes('Insert transcript'));
  });

  it('video label is transcript-first with the token warning hook', () => {
    assert.ok(videoPlanLabel(720).includes('12 min — will be transcribed'));
    assert.ok(videoPlanLabel(720, 60_000).includes('≈60,000 video tokens at 1 FPS'));
  });
});

describe('blocked pipeline client states (M-23…M-27/B12)', () => {
  it('each kind renders unavailable-by-catalogue with empty counts', () => {
    for (const kind of ['spreadsheet', 'archive', 'notebook', 'dataset'] as const) {
      const state = unavailablePipelineState(kind);
      assert.equal(state.status, 'unavailable-by-catalogue');
      assert.equal(state.label, PIPELINE_BLOCKED_LABEL);
      assert.deepEqual(state.manifest.counts, {});
      assert.equal(state.manifest.truncated, false);
    }
  });
});
