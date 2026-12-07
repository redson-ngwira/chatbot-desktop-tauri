// Check-result evidence card (A-05): structured fields from the
// single verification EvidenceRefs model (command / exit /
// duration / bounded IO / proposal hash), plus review-pass
// findings (severity P0–P3, confidence, priority, path/line,
// overallVerdict/overallExplanation). When no evidence ref has
// arrived the card is a LABELLED INTERIM and invents nothing.

import type { CheckPayload } from './ArtifactRegistry.ts';
import {
  checkCollapsedTitle, checkFactsLine, checkOutputText, formatReviewFinding, toEvidenceView,
} from './checkModel.ts';
import './artifacts.css';

export interface CheckArtifactProps {
  payload: CheckPayload;
  /** Inspector caps: larger bounded output when raw output is supplied (A-02). */
  inspector?: boolean;
  onOpenFile?(path: string): void;
}

export function CheckArtifact(props: CheckArtifactProps) {
  const { payload } = props;
  const view = toEvidenceView(payload.evidence);

  if (view === null) {
    return (
      <div className="cm-art-check cm-art-check--interim">
        <p className="cm-art-note" role="status">
          <strong>Interim check card.</strong> Structured evidence (command, exit, duration) has not arrived
          yet{payload.title !== undefined ? ` — ${payload.title}` : ''}; no result is invented here.
        </p>
      </div>
    );
  }

  const title = checkCollapsedTitle(view, payload.title);
  const spillPath = payload.spillPath ?? view.path;
  const output = checkOutputText(view, payload.rawOutput, props.inspector === true);
  const failed = view.isFailure;

  return (
    <div className={`cm-art-check${failed ? ' cm-art-check--failed' : ''}`}>
      <p className="cm-art-check-head">
        <strong>{title}</strong>
        <span className="cm-art-badge">{view.state}</span>
        {view.timedOut ? <span className="cm-art-badge">timed out — not a failure, not an exit</span> : null}
      </p>
      <dl className="cm-art-facts">
        <div><dt>Command</dt><dd>{view.command !== '' ? view.command : '(no command recorded)'}</dd></div>
        <div>
          <dt>Result</dt>
          <dd>{view.timedOut ? 'timed out' : view.exitCode !== null ? `exit ${view.exitCode}` : view.state}</dd>
        </div>
        {view.durationLabel !== undefined ? (
          <div><dt>Duration</dt><dd>{view.durationLabel}</dd></div>
        ) : null}
        {view.proposalHash !== undefined && view.proposalHash !== '' ? (
          <div><dt>Proposal hash</dt><dd>{view.proposalHash}</dd></div>
        ) : null}
        {view.path !== undefined ? (
          <div><dt>Path</dt><dd>{view.path}</dd></div>
        ) : null}
      </dl>
      <p className="cm-art-note">{checkFactsLine(view)}</p>

      {view.findings.length > 0 ? (
        <section aria-label="Review findings">
          <h4 className="cm-art-section-head">Findings ({view.findings.length})</h4>
          <ul className="cm-art-list">
            {view.findings.map((f, i) => <li key={i}>{formatReviewFinding(f)}</li>)}
          </ul>
        </section>
      ) : null}
      {view.overallVerdict !== undefined ? (
        <p><strong>Verdict:</strong> {view.overallVerdict}</p>
      ) : null}
      {view.overallExplanation !== undefined && view.overallExplanation !== '' ? (
        <div>
          <h4 className="cm-art-section-head">Explanation</h4>
          <p className="cm-art-body-text">{view.overallExplanation}</p>
          {view.findings.length === 0 && view.kind === 'review' ? (
            <p className="cm-art-note">No structured findings were parsed — this explanation is shown verbatim; no findings are invented.</p>
          ) : null}
        </div>
      ) : null}

      {output !== '' ? (
        <div>
          <h4 className="cm-art-section-head">Output</h4>
          <pre className="cm-art-output">{output}</pre>
          {view.omittedChars > 0 ? (
            <p className="cm-art-note" role="status">
              +{view.omittedChars.toLocaleString()} chars omitted ({view.totalChars.toLocaleString()} total)
              {spillPath !== undefined ? ' — full output at the spill path below.' : ' — no spill path was attached to this evidence.'}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="cm-art-actions">
        {spillPath !== undefined && spillPath !== '' ? (
          <button type="button" className="cm-art-btn" disabled={props.onOpenFile === undefined}
            title={props.onOpenFile === undefined ? 'Files seam not wired in this host.' : `Open spill path ${spillPath}`}
            onClick={() => props.onOpenFile?.(spillPath)}>
            Open spill path
          </button>
        ) : (
          <span className="cm-art-note">No spill path attached — nothing opens from this card alone.</span>
        )}
      </div>
    </div>
  );
}
