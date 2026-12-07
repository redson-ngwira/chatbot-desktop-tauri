// Check fixtures (A-05): consumes the single EvidenceRefs model —
// structured fields, review-pass schema (V-17), malformed-JSON
// plain-text fallback, and labelled interim when nothing arrived.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkCollapsedTitle, checkFactsLine, formatReviewFinding, isInterimCheck, toEvidenceView,
  type EvidenceView,
} from './checkModel.ts';

const assertMatch = (value: string, pattern: RegExp) => assert.ok(pattern.test(value));

function must(view: EvidenceView | null): EvidenceView {
  assert.ok(view !== null);
  return view as EvidenceView;
}

describe('evidence consumption (X-17 single model)', () => {
  it('classifies raw evidence inputs through the verification model', () => {
    const view = must(toEvidenceView({ id: 'c1', kind: 'check', command: 'cargo test', exitCode: 2, durationMs: 1200, proposalHash: 'abc123' }));
    assert.equal(view.state, 'failure');
    assert.equal(view.isFailure, true);
    assert.equal(checkCollapsedTitle(view), 'Check failed · cargo test');
    assertMatch(checkFactsLine(view), /exit 2/);
    assertMatch(checkFactsLine(view), /proposal abc123/);
  });

  it('passes an already-classified EvidenceView through unchanged', () => {
    const view = must(toEvidenceView({ id: 'c2', command: 'npm run build', exitCode: 0 }));
    const again = toEvidenceView(view);
    assert.equal(again, view);
    assert.equal(checkCollapsedTitle(must(again)), 'Check passed · npm run build');
  });

  it('timeout is its own collapsed title, never failure', () => {
    const view = must(toEvidenceView({ id: 't', command: 'make slow', timedOut: true, durationMs: 30000 }));
    assert.equal(checkCollapsedTitle(view), 'Check timed out · make slow');
    assertMatch(checkFactsLine(view), /timed out/);
  });

  it('no evidence at all is a labelled interim, never an invented result', () => {
    assert.equal(isInterimCheck(undefined), true);
    assert.equal(toEvidenceView(undefined), null);
    assert.equal(toEvidenceView(null), null);
    assert.equal(isInterimCheck(toEvidenceView({ id: 'c', exitCode: 0 })), false);
  });
});

describe('review-pass schema (V-17/A-05)', () => {
  it('carries severity/confidence/priority/path/line + verdict + explanation', () => {
    const view = must(toEvidenceView({
      id: 'r1', kind: 'review', command: 'ai-review',
      review: JSON.stringify({
        findings: [{ severity: 'P1', confidence: 0.8, priority: 'high', path: 'src/a.ts', line: 12 }],
        overallVerdict: 'changes-requested',
        overallExplanation: 'One issue.',
      }),
    }));
    assert.equal(view.findings.length, 1);
    assert.equal(view.findings[0]?.severity, 'P1');
    const finding = view.findings[0];
    assert.ok(finding !== undefined);
    assert.equal(
      formatReviewFinding(finding as EvidenceView['findings'][number]),
      'P1 · confidence 0.8 · priority high · src/a.ts:12',
    );
    assert.equal(view.overallVerdict, 'changes-requested');
    assert.equal(view.overallExplanation, 'One issue.');
  });

  it('malformed reviewer JSON degrades to plain-text explanation with zero invented findings', () => {
    const view = must(toEvidenceView({ id: 'r2', kind: 'review', output: '{not json!! overall: looks fine-ish' }));
    assert.deepEqual(view.findings, []);
    assert.ok((view.overallExplanation ?? '').includes('looks fine-ish'));
  });
});
