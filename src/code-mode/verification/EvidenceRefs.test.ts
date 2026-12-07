// Evidence model fixtures (V-13/V-14/V-17/V-19, B6/B10/B12):
// classifier states with timeout≠failure, review JSON-first parse
// with plain-text fallback, secret redaction, trace windows,
// open-action rules.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyEvidence, evidenceOpenAction, filterEvidence, outputEvidence,
  parseReviewEvidence, redactSecrets, windowTraceRows, type EvidenceView,
} from './EvidenceRefs.ts';

describe('classifier (X-17 single model)', () => {
  it('exit codes drive success/failure; running rows stay running', () => {
    assert.equal(classifyEvidence({ id: 'a', exitCode: 0 }).state, 'success');
    const failed = classifyEvidence({ id: 'b', exitCode: 2, command: 'npm test' });
    assert.equal(failed.state, 'failure');
    assert.equal(failed.isFailure, true);
    assert.equal(classifyEvidence({ id: 'c', startedAtMs: 100 }, 1600).state, 'running');
  });

  it('timeout is neither failure nor exit (G-55)', () => {
    const view = classifyEvidence({ id: 't', timedOut: true, exitCode: null, durationMs: 30000 });
    assert.equal(view.state, 'timeout');
    assert.equal(view.isFailure, false);
    assert.equal(view.exitCode, null);
  });

  it('denied/refused states classify as denied', () => {
    assert.equal(classifyEvidence({ id: 'd', state: 'denied' }).state, 'denied');
  });

  it('output is sanitised and bounded with an omission count', () => {
    const view = classifyEvidence({ id: 'o', exitCode: 0, output: 'y'.repeat(5000) });
    assert.ok(view.omittedChars > 0);
    assert.ok(/chars omitted/.test(view.outputText));
  });
});

describe('review evidence (V-17/B12)', () => {
  it('parses findings with severity/confidence/path/line + verdict', () => {
    const parsed = parseReviewEvidence(JSON.stringify({
      findings: [{ severity: 'P1', confidence: 0.8, priority: 'high', path: 'src/a.ts', line: 12 }],
      overallVerdict: 'changes-requested',
      overallExplanation: 'One issue.',
    }));
    assert.equal(parsed.findings.length, 1);
    assert.equal(parsed.findings[0].severity, 'P1');
    assert.equal(parsed.findings[0].path, 'src/a.ts');
    assert.equal(parsed.overallVerdict, 'changes-requested');
    assert.equal(parsed.overallExplanation, 'One issue.');
  });

  it('malformed JSON degrades to plain-text explanation, zero invented findings', () => {
    const parsed = parseReviewEvidence('{not json!! overall: looks fine-ish');
    assert.deepEqual(parsed.findings, []);
    assert.ok(/looks fine-ish/.test(parsed.overallExplanation ?? ''));
  });

  it('invalid severities are dropped, never invented; empty text stays absent', () => {
    const parsed = parseReviewEvidence({ findings: [{ severity: 'P9' }, { severity: 'P3' }] });
    assert.equal(parsed.findings.length, 1);
    assert.equal(parsed.findings[0].severity, 'P3');
    assert.deepEqual(parseReviewEvidence(''), { findings: [] });
  });
});

describe('redaction + OSC (V-19/B10)', () => {
  it('secret-shaped strings are redacted; synthetic placeholders survive', () => {
    const out = redactSecrets('key sk-abcdefghijklmnopqrstuvwxyz0123456789 and sk-REDACTED-0001 password=hunter2');
    assert.ok(!out.includes('sk-abcdefghij'));
    assert.ok(out.includes('sk-REDACTED-0001'));
    assert.ok(!out.includes('hunter2'));
    assert.ok(out.includes('«redacted»'));
  });

  it('OSC 52 payload never reaches trace text', () => {
    const view = classifyEvidence({ id: 'osc', exitCode: 0, output: '\x1b]52;c;ZXZpbA==\x07visible' });
    assert.equal(view.outputText, 'visible');
  });
});

describe('trace filtering + windows + outputs (V-13/V-14)', () => {
  const views: EvidenceView[] = [
    classifyEvidence({ id: '1', kind: 'command', command: 'npm test', exitCode: 1 }),
    classifyEvidence({ id: '2', kind: 'command', command: 'ls', exitCode: 0 }),
    classifyEvidence({ id: '3', kind: 'review', command: 'review', exitCode: 0 }),
    classifyEvidence({ id: '4', kind: 'output', command: 'build', exitCode: 0, path: 'dist/app.js' }),
  ];

  it('failures filter excludes timeouts; query searches command text', () => {
    assert.deepEqual(filterEvidence(views, { filter: 'failures', query: '' }).map((v) => v.id), ['1']);
    assert.deepEqual(filterEvidence(views, { filter: 'commands', query: 'npm' }).map((v) => v.id), ['1']);
    assert.equal(filterEvidence(views, { filter: 'all', query: 'zzz' }).length, 0);
  });

  it('window keeps the newest rows and counts the omitted rest', () => {
    const many = Array.from({ length: 250 }, (_, i) =>
      classifyEvidence({ id: `r${i}`, exitCode: 0 }));
    const { rows, omitted } = windowTraceRows(many);
    assert.equal(rows.length, 200);
    assert.equal(omitted, 50);
    assert.equal(rows[0].id, 'r50');
  });

  it('open action requires an explicit path; outputs list carries files', () => {
    assert.deepEqual(evidenceOpenAction(views[3]), { kind: 'file', path: 'dist/app.js' });
    assert.equal(evidenceOpenAction(views[0]).kind, 'none');
    assert.deepEqual(outputEvidence(views).map((v) => v.id), ['4']);
  });
});
