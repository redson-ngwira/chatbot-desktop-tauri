// Pure check-card derivations (A-05): consumes the single
// verification evidence model (`classifyEvidence` / `EvidenceView`
// from EvidenceRefs) — this folder defines no second evidence
// type. Review-pass findings ride the same view (severity P0–P3,
// confidence, priority, path/line, overallVerdict/Explanation).

import {
  classifyEvidence, inspectorOutput,
  type EvidenceInput, type EvidenceView, type ReviewFinding,
} from '../verification/EvidenceRefs.ts';

export type { EvidenceInput, EvidenceView, ReviewFinding };

function isEvidenceView(value: EvidenceInput | EvidenceView): value is EvidenceView {
  const v = value as EvidenceView;
  return typeof v.outputText === 'string' && Array.isArray(v.findings) && typeof v.state === 'string';
}

/**
 * Normalise a check payload's evidence into the single EvidenceView:
 * already-classified views pass through; raw inputs are classified
 * by the verification model. Null when nothing usable was supplied.
 */
export function toEvidenceView(
  evidence: EvidenceInput | EvidenceView | null | undefined,
  nowMs?: number,
): EvidenceView | null {
  if (evidence === null || evidence === undefined || typeof evidence !== 'object') return null;
  if (isEvidenceView(evidence)) return evidence;
  return classifyEvidence(evidence as EvidenceInput, nowMs);
}

/** True when no evidence ref arrived at all — the card is a labelled interim only. */
export function isInterimCheck(evidence: EvidenceInput | EvidenceView | null | undefined): boolean {
  return evidence === null || evidence === undefined;
}

/** One-line collapsed title (A-02): state word + command, textual not colour-only. */
export function checkCollapsedTitle(view: EvidenceView, fallbackTitle?: string): string {
  const cmd = view.command !== '' ? view.command : (fallbackTitle ?? 'check');
  switch (view.state) {
    case 'failure': return `Check failed · ${cmd}`;
    case 'denied': return `Check denied · ${cmd}`;
    case 'timeout': return `Check timed out · ${cmd}`;
    case 'running': return `Check running · ${cmd}`;
    case 'success': return `Check passed · ${cmd}`;
    default: return `Check · ${cmd}`;
  }
}

/** Verbatim-ish facts line: only fields that exist are named. */
export function checkFactsLine(view: EvidenceView): string {
  const parts: string[] = [];
  if (view.timedOut) parts.push('timed out (no exit code)');
  else if (view.exitCode !== null) parts.push(`exit ${view.exitCode}`);
  if (view.durationLabel !== undefined) parts.push(view.durationLabel);
  if (view.proposalHash !== undefined && view.proposalHash !== '') parts.push(`proposal ${view.proposalHash}`);
  return parts.join(' · ');
}

/** One review finding as a single spoken line: severity/confidence/priority/path:line. */
export function formatReviewFinding(finding: ReviewFinding): string {
  const parts: string[] = [finding.severity];
  if (finding.confidence !== undefined) parts.push(`confidence ${finding.confidence}`);
  if (finding.priority !== undefined && finding.priority !== '') parts.push(`priority ${finding.priority}`);
  if (finding.path !== undefined && finding.path !== '') {
    parts.push(finding.line !== undefined ? `${finding.path}:${finding.line}` : finding.path);
  }
  return parts.join(' · ');
}

/** Bounded output for chat caps, or the larger inspector cap when raw output is supplied. */
export function checkOutputText(view: EvidenceView, rawOutput: string | undefined, inspector: boolean): string {
  if (inspector && rawOutput !== undefined && rawOutput !== '') return inspectorOutput(view, rawOutput).text;
  return view.outputText;
}
