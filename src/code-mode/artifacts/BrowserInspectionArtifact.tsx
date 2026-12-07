// Browser-inspection card (A-15): bounded PreviewReport ref,
// text-first. Renders origin/path/numbers + overflow honesty
// lines verbatim from the report ref, holds NO page text/ids,
// and states send-report provenance (user-pressed, one-way
// human→context per verification V-11; inserted context stays
// labelled untrusted-data). Element picks arrive via verification
// V-22 tray context, never rendered from this card.

import { redactSecrets } from '../verification/EvidenceRefs.ts';
import { buildComposerText, overflowSummary } from '../verification/PreviewModel.ts';
import type { BrowserInspectionPayload } from './ArtifactRegistry.ts';
import { EvidenceMediaArtifact } from './EvidenceMediaArtifact.tsx';
import './artifacts.css';

export interface BrowserInspectionArtifactProps {
  payload: BrowserInspectionPayload;
  /** V-11 user-pressed send into the composer as untrusted page-derived context. */
  onSendToComposer?(text: string): void;
  onOpenFile?(path: string): void;
}

export function BrowserInspectionArtifact(props: BrowserInspectionArtifactProps) {
  const { payload } = props;
  const report = payload.report ?? null;
  const provenance = payload.sentByUser === true
    ? 'Sent by you from Inspect (user-pressed, one-way human→context). Inserted context stays labelled untrusted-data.'
    : payload.provenance !== undefined && payload.provenance !== ''
      ? payload.provenance
      : 'Provenance not recorded on this report ref.';

  return (
    <div className="cm-art-inspection">
      <p className="cm-art-note">{provenance}</p>
      {report === null ? (
        <p className="cm-art-note" role="status">
          No inspection report attached to this card yet — the bounded report arrives as a typed PreviewReport ref.
        </p>
      ) : (
        <>
          <dl className="cm-art-facts">
            <div><dt>Origin</dt><dd>{report.origin}</dd></div>
            <div><dt>Path</dt><dd>{redactSecrets(report.path)}</dd></div>
            <div><dt>Viewport</dt><dd>{report.width}×{report.height} (page)</dd></div>
            <div><dt>Host window</dt><dd>{report.hostWidth ?? '?'}×{report.hostHeight ?? '?'}</dd></div>
            <div><dt>Document</dt><dd>{report.documentWidth}×{report.documentHeight}</dd></div>
            <div><dt>DPR</dt><dd>{report.dpr}</dd></div>
            <div><dt>DOM ready</dt><dd>{Math.round(report.domReadyMs)} ms</dd></div>
            <div><dt>Load</dt><dd>{Math.round(report.loadMs)} ms</dd></div>
            <div><dt>Scanned</dt><dd>{report.scanCount}</dd></div>
            <div><dt>Overflowing</dt><dd>{overflowSummary(report)}</dd></div>
          </dl>
          {report.sizeMismatch ? (
            <p className="cm-art-alert" role="alert">
              Host/page size mismatch: host window and page-reported size disagree (zoom or scaling divergence).
            </p>
          ) : null}
          {report.overflow.length > 0 ? (
            <ul className="cm-art-list" aria-label="Overflowing elements (verbatim from the report ref)">
              {report.overflow.map((o, i) => (
                <li key={i}>{o.tag} — left {o.left}, right {o.right}, width {o.width}</li>
              ))}
            </ul>
          ) : null}
          <p className="cm-art-note">
            Console errors: {report.consoleEntries.length} shown of {report.consoleTotal}
            {report.consoleDropped > 0 ? ` (${report.consoleDropped} dropped from the ring)` : ''}.
          </p>
          <div className="cm-art-actions">
            <button type="button" className="cm-art-btn"
              disabled={props.onSendToComposer === undefined}
              title={props.onSendToComposer === undefined
                ? 'Composer seam not wired in this host'
                : 'Insert this bounded report as untrusted page-derived context'}
              onClick={() => props.onSendToComposer?.(buildComposerText(report))}>
              Send report
            </button>
            {props.onSendToComposer === undefined ? (
              <span className="cm-art-note">Send unavailable: the composer seam is not wired in this host.</span>
            ) : null}
          </div>
        </>
      )}
      {payload.screenshots !== undefined && payload.screenshots.length > 0 ? (
        <div className="cm-art-evidence-slots" aria-label="Stored captures">
          {payload.screenshots.map((shot, i) => (
            <EvidenceMediaArtifact key={i} evidence={shot} onOpenFile={props.onOpenFile} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
