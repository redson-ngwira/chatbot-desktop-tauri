// Bounded preview report render (V-09…V-11, V-18; PLAN F11-T2).
// Pull-only evidence: shown only after an explicit Inspect, with
// honest overflow totals, the host/page size-mismatch flag named,
// timings and DPR. No element text/ids/classes exist in the host
// report shape — nothing here invents them. Resizing or changing
// preset invalidates the shown report (`stale`): stale measurements
// are dimmed and labelled, never presented as current (B8).

import { useState } from 'react';
import type { InspectReport } from '../bridge/shapes/preview.ts';
import { redactSecrets } from './EvidenceRefs.ts';
import { buildComposerText, buildCopyText, overflowSummary } from './PreviewModel.ts';

export interface PreviewReportProps {
  report: InspectReport | null;
  /** Window/preset changed since this report was taken (V-18). */
  stale?: boolean;
  /** V-11: user-pressed send into the composer as untrusted-data. */
  onSendToComposer?(text: string): void;
}

export function PreviewReport(props: PreviewReportProps) {
  const { report } = props;
  const [copied, setCopied] = useState('');
  if (report === null) {
    return (
      <p className="cm-ver-empty" role="status">
        No inspection yet. Press Inspect to pull a bounded report from the page (nothing streams before that).
      </p>
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyText(report));
      setCopied('Copied origin, path and numbers.');
    } catch {
      setCopied('Copy unavailable here — use Send to composer instead.');
    }
  };
  return (
    <section className={`cm-ver-report${props.stale === true ? ' is-stale' : ''}`}
      aria-label="Preview inspection report" data-stale={props.stale === true || undefined}>
      {props.stale === true ? (
        <p className="cm-ver-note" role="status">
          Report invalidated — the window size or preset changed. Press Inspect again; this report is not current.
        </p>
      ) : null}
      {report.sizeMismatch ? (
        <p className="cm-ver-note" role="alert">
          Host/page size mismatch: host window and page-reported size disagree (zoom or scaling divergence).
        </p>
      ) : null}
      <dl className="cm-ver-report-grid">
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
      {report.overflow.length > 0 ? (
        <ul className="cm-ver-report-list">
          {report.overflow.map((o, i) => (
            <li key={i}>{o.tag} — left {o.left}, right {o.right}, width {o.width}</li>
          ))}
        </ul>
      ) : null}
      <p className="cm-ver-note">
        Console errors (pulled on Inspect only): {report.consoleEntries.length} shown of {report.consoleTotal}
        {report.consoleDropped > 0 ? ` (${report.consoleDropped} dropped from the ring)` : ''}.
      </p>
      {report.consoleEntries.length > 0 ? (
        <ul className="cm-ver-report-list">
          {report.consoleEntries.map((e, i) => (
            <li key={i}>[{e.level}] {redactSecrets(e.message)}</li>
          ))}
        </ul>
      ) : null}
      <div className="cm-ver-row">
        <button type="button" className="cm-ver-btn" onClick={() => void copy()}>
          Copy numbers
        </button>
        <button type="button" className="cm-ver-btn"
          onClick={() => props.onSendToComposer?.(buildComposerText(report))}
          disabled={props.onSendToComposer === undefined}
          title={props.onSendToComposer === undefined
            ? 'Composer seam not wired by the shell yet'
            : 'Insert this bounded report as untrusted page-derived context'}>
          Send report to composer
        </button>
        {copied !== '' ? <span className="cm-ver-note" role="status">{copied}</span> : null}
        {props.onSendToComposer === undefined ? (
          <span className="cm-ver-note">Send unavailable: the shell has not wired the composer tray seam yet.</span>
        ) : null}
      </div>
    </section>
  );
}
