// steps.ts fixtures (C-01…C-08, C-46, C-49, C-51): grouping,
// describers, orphan rows, failure summary replacement, unknown
// preservation, head/tail truncation, TOC anchors, compaction.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn } from '../session/record/schema.ts';
import {
  buildSteps, compactionInsertIndex, describeToolCall, formatDuration,
  groupTools, headTailLines, omissionLine, promptTocAnchors,
  shouldFoldStep, splitProseBlocks, tailCommitSplit,
} from './steps.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

const turns: SessionTurn[] = [
  { role: 'user', content: 'fix the parser', id: 'u1' },
  {
    role: 'assistant', content: 'Looking.',
    calls: [
      { id: 'c1', name: 'list_files', arguments: '{"path":"/proj"}' },
      { id: 'c2', name: 'read_file', arguments: '{"path":"/proj/src/a.ts"}' },
      { id: 'c3', name: 'search_files', arguments: '{"query":"parse"}' },
    ],
  },
  { role: 'tool', toolId: 'c1', content: 'src/' },
  { role: 'tool', toolId: 'c2', content: 'line1\nline2' },
  { role: 'tool', toolId: 'c3', content: 'src/a.ts:1', failed: true },
  { role: 'assistant', content: 'Found it.' },
];

describe('buildSteps grouping (C-01)', () => {
  it('user, assistant+tools, assistant prose steps in order', () => {
    const steps = buildSteps(turns, { root: '/proj' });
    assert.deepEqual(steps.map((s) => s.kind), ['user', 'assistant', 'assistant']);
    assert.equal(steps[1].tools.length, 3);
    assert.equal(steps[1].text, 'Looking.');
  });

  it('describes summaries workspace-relative (C-03/C-07)', () => {
    const steps = buildSteps(turns, { root: '/proj' });
    assert.equal(steps[1].tools[0].summary, 'List .');
    assert.equal(steps[1].tools[1].summary, 'Read src/a.ts');
    assert.equal(steps[1].tools[1].path, 'src/a.ts');
    assert.equal(steps[1].tools[1].singlePath, true);
    // c3 failed, so its summary is the failure line (asserted below);
    // the describer itself still yields the search summary.
    assert.equal(describeToolCall('search_files', '{"query":"parse"}').summary,
      'Search for “parse”');
  });

  it('failure replaces the summary with the first error line (C-03)', () => {
    const steps = buildSteps(turns, { root: '/proj' });
    const failed = steps[1].tools[2];
    assert.equal(failed.state, 'error');
    assert.equal(failed.summary, 'src/a.ts:1');
    assert.ok(failed.argsSummary.includes('parse'));
  });

  it('orphan result renders as its own labelled row, never merged (C-03)', () => {
    const steps = buildSteps([
      { role: 'assistant', content: 'hi' },
      { role: 'tool', toolId: 'ghost', content: 'lost result' },
    ]);
    const orphan = steps.find((s) => s.kind === 'orphan');
    assert.ok(orphan !== undefined);
    assert.equal(orphan!.tools.length, 1);
    assert.equal(orphan!.tools[0].orphan, true);
    match_(orphan!.text, /without a matching call \(ghost\)/);
  });

  it('interrupted synthetic closer reads interrupted, not running (C-48)', () => {
    const steps = buildSteps([
      {
        role: 'assistant', content: '',
        calls: [{ id: 'c9', name: 'read_file', arguments: '{"path":"x"}' }],
      },
      { role: 'tool', toolId: 'c9', content: 'ended early', trace: { state: 'interrupted' } },
    ]);
    assert.equal(steps[0].tools[0].state, 'interrupted');
    assert.equal(steps[0].tools[0].interrupted, true);
    assert.equal(steps[0].interrupted, true);
  });

  it('search exit 1 renders dimmed informational, never terminal failure (C-03)', () => {
    const content = JSON.stringify({
      program: 'grep', exitCode: 1, class: 'failed',
      stdoutPreview: '', stderrPreview: '',
    });
    const steps = buildSteps([
      {
        role: 'assistant', content: '',
        calls: [{ id: 'c1', name: 'run_project_command', arguments: '{"program":"grep","args":["x"]}' }],
      },
      { role: 'tool', toolId: 'c1', content, failed: true, trace: { state: 'failed' } },
    ]);
    const tool = steps[0].tools[0];
    assert.equal(tool.state, 'informational');
    assert.equal(tool.informational, true);
    assert.equal(tool.stateLabel, 'No matches (exit 1)');
  });

  it('unknown tool + unknown status preserve raw payload, never coerced (C-04/C-51)', () => {
    const steps = buildSteps([
      {
        role: 'assistant', content: '',
        calls: [{ id: 'c1', name: 'mystery_tool', arguments: '{"x":1}' }],
      },
    ], { live: [{ id: 'c1', name: 'mystery_tool', arguments: '{"x":1}', status: 'weird' }] });
    const tool = steps[0].tools[0];
    assert.equal(tool.kind, 'unknown');
    assert.equal(tool.unknownTool, true);
    assert.equal(tool.state, 'unknown');
    assert.equal(tool.unknownStatus, 'weird');
    match_(tool.rawPayload, /mystery_tool/);
    match_(tool.summary, /unknown tool/);
  });

  it('malformed arguments never throw (C-04)', () => {
    const d = describeToolCall('read_file', 'not json');
    assert.equal(d.summary, 'Read a file');
    const steps = buildSteps([{
      role: 'assistant', content: '',
      calls: [{ id: 'c', name: 'read_file', arguments: '{broken' }],
    }]);
    assert.equal(steps[0].tools[0].state, 'pending');
  });

  it('backend reasoning rides the assistant step only (C-30 mount derivation)', () => {
    const steps = buildSteps([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'done', reasoning: 'first line\nsecond line' },
      { role: 'assistant', content: 'no reasoning here' },
    ]);
    assert.equal(steps[0].reasoning, undefined);
    assert.equal(steps[1].reasoning, 'first line\nsecond line');
    assert.equal(steps[2].reasoning, undefined);
    // Whitespace-only reasoning never mounts a row.
    const blank = buildSteps([{ role: 'assistant', content: 'x', reasoning: '  \n ' }]);
    assert.equal(blank[0].reasoning, undefined);
  });

  it('settled live call reads Done, not unknown (onLiveTool phase)', () => {
    const steps = buildSteps([{
      role: 'assistant', content: '',
      calls: [{ id: 'c1', name: 'run_project_command', arguments: '{"program":"ls"}' }],
    }], { live: [{ id: 'c1', name: 'run_project_command', arguments: '{"program":"ls"}', status: 'settled', output: 'ok' }] });
    assert.equal(steps[0].tools[0].state, 'success');
    assert.equal(steps[0].tools[0].stateLabel, 'Done');
  });

  it('live running call enriches the committed row', () => {
    const steps = buildSteps([{
      role: 'assistant', content: '',
      calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a"}' }],
    }], { live: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a"}', status: 'running' }] });
    assert.equal(steps[0].tools[0].state, 'running');
  });
});

describe('groupTools exploring fold (C-06)', () => {
  it('consecutive reads fold; a failing call breaks the group', () => {
    const steps = buildSteps(turns, { root: '/proj' });
    const groups = groupTools(steps[1].tools);
    // c1+c2 fold (2 reads), failed c3 breaks out as its own row.
    assert.equal(groups[0].kind, 'exploring');
    if (groups[0].kind === 'exploring') assert.equal(groups[0].tools.length, 2);
    assert.equal(groups[1].kind, 'single');
    if (groups[1].kind === 'single') assert.equal(groups[1].tool.callId, 'c3');
  });

  it('a lone read stays a single row', () => {
    const steps = buildSteps([{
      role: 'assistant', content: '',
      calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a"}' }],
    }, { role: 'tool', toolId: 'c1', content: 'x' }]);
    const groups = groupTools(steps[0].tools);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].kind, 'single');
  });
});

describe('headTailLines + omission (C-05/C-49)', () => {
  it('500-line output shows head+tail plus explicit count', () => {
    const text = Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join('\n');
    const view = headTailLines(text);
    assert.equal(view.head.length, 20);
    assert.equal(view.tail.length, 20);
    assert.equal(view.omittedLines, 460);
    assert.equal(view.totalLines, 500);
    assert.equal(view.head[0], 'line 1');
    assert.equal(view.tail[19], 'line 500');
  });

  it('omission line carries the expand hint verbatim', () => {
    assert.equal(
      omissionLine(460, 'ctrl+o to view transcript'),
      '… +460 lines (ctrl+o to view transcript)');
    assert.equal(omissionLine(1), '… +1 line');
  });

  it('short text is never truncated', () => {
    const view = headTailLines('a\nb\nc');
    assert.equal(view.omittedLines, 0);
    assert.equal(view.head.length, 3);
  });
});

describe('duration, blocks, TOC, compaction (C-08/C-02/C-29/C-46)', () => {
  it('formats durations', () => {
    assert.equal(formatDuration(400), '400ms');
    assert.equal(formatDuration(1500), '1.5s');
    assert.equal(formatDuration(65_000), '1m 05s');
    assert.equal(formatDuration(undefined), undefined);
  });

  it('trailing two blocks stay mutable; earlier blocks commit', () => {
    const blocks = splitProseBlocks('one\n\ntwo\n\nthree\n\nfour');
    assert.deepEqual(blocks, ['one', 'two', 'three', 'four']);
    const split = tailCommitSplit(blocks);
    assert.deepEqual(split.committed, ['one', 'two']);
    assert.deepEqual(split.mutable, ['three', 'four']);
    assert.deepEqual(tailCommitSplit(['only']).mutable, ['only']);
  });

  it('TOC anchors are user prompts only', () => {
    const anchors = promptTocAnchors(buildSteps(turns));
    assert.equal(anchors.length, 1);
    assert.deepEqual(anchors[0], {
      turnIndex: 0, label: 'fix the parser', anchorId: 'cm-conv-turn-0',
    });
  });

  it('compaction inserts after shadowed turns, never hiding them', () => {
    const steps = buildSteps(turns);
    assert.equal(compactionInsertIndex(steps, 0), 0);
    assert.equal(compactionInsertIndex(steps, 1), 1);
    assert.equal(compactionInsertIndex(steps, 99), steps.length);
  });

  it('process rows fold at turn end unless a decision is pending', () => {
    assert.equal(shouldFoldStep({ turnEnded: true, hasPendingDecision: false, hasLive: false }), true);
    assert.equal(shouldFoldStep({ turnEnded: true, hasPendingDecision: true, hasLive: false }), false);
    assert.equal(shouldFoldStep({ turnEnded: false, hasPendingDecision: false, hasLive: true }), false);
  });
});
