// F22-sequenced halves (M-17/M-18/M-20, B10/B11 client states):
// folder model counts, outside-root refusal, explicit transcript
// insert, unavailable-by-catalogue chips with no fabricated data.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
import {
  FOLDER_DROP_GUIDANCE,
  PIPELINE_BLOCKED_LABEL,
  admitAudio,
  audioStateLabel,
  checkFolderEntryCaps,
  citedFramesLabel,
  collectDroppedEntries,
  deriveSpeechState,
  expandFolder,
  folderExpansionLabel,
  insertTranscriptAtCaret,
  planFolderDrop,
  planTranscriptInsert,
  unavailablePipelineState,
  validateCitedIntervals,
  validateDroppedEntryPath,
  videoPlanLabel,
  type DroppedEntryLike,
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

describe('folder-drop experiment branches (M-18, F22-T3)', () => {
  const inside = { totalEntries: 12, insideProjectRoot: true };

  it('unproven capture + no host seam = recorded refusal with M-17 guidance', () => {
    const plan = planFolderDrop(inside, {
      absolutePathCaptured: false,
      hostFolderSeamAvailable: false,
    });
    assert.equal(plan.branch, 'refused-unproven');
    assert.equal(plan.expansion.countsAsContextPath, 0);
    match(folderExpansionLabel(plan.expansion), /not proven|Drop individual files/);
  });

  it('host seam available selects the host-seam branch with a 1-path chip', () => {
    const plan = planFolderDrop(inside, {
      absolutePathCaptured: false,
      hostFolderSeamAvailable: true,
    });
    assert.equal(plan.branch, 'host-seam');
    assert.equal(plan.expansion.countsAsContextPath, 1);
  });

  it('proven absolute capture selects path-capture; outside-root still refuses', () => {
    const plan = planFolderDrop(inside, {
      absolutePathCaptured: true,
      hostFolderSeamAvailable: false,
    });
    assert.equal(plan.branch, 'path-capture');
    const outside = planFolderDrop(
      { totalEntries: 12, insideProjectRoot: false },
      { absolutePathCaptured: true, hostFolderSeamAvailable: true },
    );
    assert.equal(outside.expansion.status, 'refused-outside-root');
  });

  it('Windows entry grammar: traversal, devices, ADS, trailing dots refused', () => {
    assert.equal(validateDroppedEntryPath('src/index.ts').ok, true);
    assert.equal(validateDroppedEntryPath('a\\b\\file.txt').ok, true);
    assert.equal(validateDroppedEntryPath('../escape.txt').ok, false);
    assert.equal(validateDroppedEntryPath('C:\\abs\\file.txt').ok, false);
    assert.equal(validateDroppedEntryPath('\\\\server\\share\\f').ok, false);
    assert.equal(validateDroppedEntryPath('CON.txt').ok, false);
    assert.equal(validateDroppedEntryPath('nul').ok, false);
    assert.equal(validateDroppedEntryPath('file.txt:ads').ok, false);
    assert.equal(validateDroppedEntryPath('dir./file.txt').ok, false);
    assert.equal(validateDroppedEntryPath('dir /file.txt').ok, false);
  });

  it('four caps + ratio/depth: over-cap listings refuse by name', () => {
    const ok = checkFolderEntryCaps([{ path: 'a/b.txt', expandedBytes: 100, compressedBytes: 100 }]);
    assert.equal(ok.ok, true);
    assert.equal(ok.depth, 2);
    const bomb = checkFolderEntryCaps([{ path: 'x.bin', expandedBytes: 1_000_000, compressedBytes: 100 }]);
    assert.equal(bomb.ok, false);
    match(bomb.reasons.join(' '), /ratio/);
    const deep = checkFolderEntryCaps([
      { path: Array.from({ length: 33 }, (_, i) => `d${i}`).join('/'), expandedBytes: 1 },
    ]);
    assert.equal(deep.ok, false);
    match(deep.reasons.join(' '), /depth/);
  });

  it('entry walker yields drop-relative paths under caps and truncates honestly', async () => {
    const leaf = (name: string): DroppedEntryLike => ({
      isFile: true, name, fullPath: `/root/${name}`,
    });
    const tree: DroppedEntryLike = {
      isDirectory: true, name: 'root', fullPath: '/root',
      createReader: () => ({
        readEntries: (cb) => cb([leaf('a.ts'), leaf('b.ts')]),
      }),
    };
    const collected = await collectDroppedEntries([
      { webkitGetAsEntry: () => tree },
      { webkitGetAsEntry: () => null },
    ]);
    assert.equal(collected.fileCount, 2);
    assert.deepEqual(collected.paths, ['/root', '/root/a.ts', '/root/b.ts']);
    const capped = await collectDroppedEntries(
      [{ webkitGetAsEntry: () => tree }],
      { maxEntries: 2 },
    );
    assert.equal(capped.truncated, true);
  });
});

describe('speech seam + transcript insert semantics (M-20)', () => {
  it('absent provider = unavailable-by-platform; admission refuses by name', () => {
    const speech = deriveSpeechState(undefined);
    assert.equal(speech.state, 'unavailable-by-platform');
    assert.equal(admitAudio(speech).status, 'unavailable-by-platform');
    assert.equal(admitAudio(deriveSpeechState({ speech: false })).status, 'unavailable-by-platform');
    assert.deepEqual(admitAudio(deriveSpeechState({ speech: true })), {
      status: 'admitted', label: 'Transcribing',
    });
  });

  it('insert is explicit-only: non-ready/empty states refuse, draft untouched', () => {
    assert.equal(planTranscriptInsert('unavailable-by-platform', 'x').kind, 'refused');
    assert.equal(planTranscriptInsert('transcribing', 'partial').kind, 'refused');
    assert.equal(planTranscriptInsert('ready-to-insert', '  ').kind, 'refused');
    assert.deepEqual(planTranscriptInsert('ready-to-insert', 'hello'), {
      kind: 'insert-transcript', transcript: 'hello',
    });
    // The only mutation path is the explicit splice the user triggers:
    const draft = 'keep me';
    const plan = planTranscriptInsert('transcribing', 'nope');
    const after = plan.kind === 'insert-transcript'
      ? insertTranscriptAtCaret(draft, 0, 0, plan.transcript).text
      : draft;
    assert.equal(after, 'keep me');
  });

  it('video frames exist only for cited intervals', () => {
    const intervals = [{ startSec: 10, endSec: 25 }, { startSec: 60, endSec: 70 }];
    assert.equal(validateCitedIntervals(intervals, 720).ok, true);
    assert.equal(validateCitedIntervals([{ startSec: 30, endSec: 30 }]).ok, false);
    assert.equal(validateCitedIntervals(intervals, 65).ok, false);
    match(citedFramesLabel(intervals), /25 frames/);
    match(citedFramesLabel([]), /transcript only/);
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
