/**
 * Page layout inspection (old `PreviewInspection`, via the bridge).
 *
 * "Inspect layout" fetches a `PageReport` via `inspectPreview`, renders
 * the layout facts + overflowing elements, and "Copy report" copies the
 * same facts as text. Extracted from `BrowserPaneNext` unchanged.
 */
import { useState } from 'react';
import { Copy, ScanLine } from 'lucide-react';
import { inspectPreview } from '../../bridge/api';
import type { PageReport } from '../../bridge/types';

export interface PageInspectionNextProps {
  id: string;
  disabled: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function layoutRows(report: PageReport): [string, string][] {
  return [
    ['CSS viewport', `${report.width} × ${report.height} px`],
    ['Document', `${report.documentWidth} × ${report.documentHeight} px`],
    ['Horizontal scroll range', `${Math.max(0, report.documentWidth - report.width)} px`],
    ['Device pixel ratio', report.pixelRatio.toFixed(2)],
    ['DOM ready', report.domReadyMs === null ? 'Unavailable' : `${report.domReadyMs} ms`],
    ['Page load', report.loadMs === null ? 'Unavailable' : `${report.loadMs} ms`],
  ];
}

function scanSummary(report: PageReport): string {
  return `${report.scanned} elements inspected${report.truncated ? ' (scan limit reached)' : ''}.`;
}

function reportText(report: PageReport): string {
  return [
    `Layout report for ${report.origin}${report.path}`,
    ...layoutRows(report).map(([label, value]) => `${label}: ${value}`),
    scanSummary(report),
    ...(report.overflow.length
      ? [
          'Elements outside the horizontal viewport (up to 12):',
          ...report.overflow.map(
            ({ tag, left, right }) => `  <${tag}>  ${left} to ${right} px`,
          ),
        ]
      : []),
  ].join('\n');
}

export function PageInspectionNext({ id, disabled }: PageInspectionNextProps) {
  const [report, setReport] = useState<PageReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  async function inspect() {
    setBusy(true);
    setError('');
    setFeedback('');
    setReport(undefined);
    try {
      setReport(await inspectPreview(id));
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  }

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportText(report));
      setFeedback('Layout report copied.');
    } catch {
      setFeedback('Could not copy the layout report.');
    }
  }

  return (
    <section className="cn-browser__inspection" aria-label="Page layout diagnostics">
      <div className="cn-browser__actions">
        <button
          type="button"
          className="cn-btn cn-btn--sm"
          onClick={() => void inspect()}
          disabled={disabled || busy}
        >
          <ScanLine size={14} aria-hidden /> {report ? 'Refresh layout report' : 'Inspect layout'}
        </button>
        {report && (
          <button type="button" className="cn-btn cn-btn--sm" onClick={() => void copyReport()}>
            <Copy size={14} aria-hidden /> Copy report
          </button>
        )}
      </div>
      {busy && <p role="status">Inspecting page layout…</p>}
      {error && (
        <p role="alert" className="cn-browser__error">
          {error}
        </p>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {report && (
        <>
          <dl className="cn-browser__report">
            {layoutRows(report).map(([label, value]) => (
              <div key={label} className="cn-browser__report-row">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {report.overflow.length > 0 && (
            <details className="cn-browser__overflow">
              <summary>Elements outside the horizontal viewport</summary>
              <ul>
                {report.overflow.map(({ tag, left, right }, index) => (
                  <li key={index}>
                    <code>{`<${tag}>`}</code> {left} to {right} px
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p>{scanSummary(report)}</p>
        </>
      )}
    </section>
  );
}

export default PageInspectionNext;
