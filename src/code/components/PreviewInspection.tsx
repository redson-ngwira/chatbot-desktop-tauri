import { invoke } from '@tauri-apps/api/core';
import { Copy, ScanLine } from 'lucide-react';
import { useState } from 'react';

type PageReport = {
  origin: string;
  path: string;
  width: number;
  height: number;
  documentWidth: number;
  documentHeight: number;
  pixelRatio: number;
  scanned: number;
  truncated: boolean;
  overflow: { tag: string; left: number; right: number }[];
  domReadyMs: number | null;
  loadMs: number | null;
};

function layout(report: PageReport) {
  return [
    ['CSS viewport', `${report.width} × ${report.height} px`],
    ['Document', `${report.documentWidth} × ${report.documentHeight} px`],
    ['Horizontal scroll range', `${Math.max(0, report.documentWidth - report.width)} px`],
    ['Device pixel ratio', report.pixelRatio.toFixed(2)],
    ['DOM ready', report.domReadyMs === null ? 'Unavailable' : `${report.domReadyMs} ms`],
    ['Page load', report.loadMs === null ? 'Unavailable' : `${report.loadMs} ms`],
  ];
}

function scanSummary(report: PageReport) {
  return `${report.scanned} elements inspected${report.truncated ? ' (scan limit reached)' : ''}.`;
}

function captureText(report: PageReport) {
  return [
    `Layout report for ${report.origin}${report.path}`,
    ...layout(report).map(([label, value]) => `${label}: ${value}`),
    scanSummary(report),
    ...(report.overflow.length
      ? ['Elements outside the horizontal viewport (up to 12):',
         ...report.overflow.map(({ tag, left, right }) => `  <${tag}>  ${left} to ${right} px`)]
      : []),
  ].join('\n');
}

export default function PreviewInspection({ id, disabled }: { id: string; disabled: boolean }) {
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
      setReport(await invoke<PageReport>('code_inspect_preview', { id }));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(captureText(report));
      setFeedback('Layout report copied.');
    } catch {
      setFeedback('Could not copy the layout report.');
    }
  }

  return (
    <section className="code-preview-inspection" aria-label="Page layout diagnostics">
      <div className="code-preview-actions">
        <button type="button" onClick={() => void inspect()} disabled={disabled || busy}>
          <ScanLine size={14} aria-hidden /> {report ? 'Refresh layout report' : 'Inspect layout'}
        </button>
        {report && <button type="button" onClick={() => void copy()}>
          <Copy size={14} aria-hidden /> Copy report
        </button>}
      </div>
      {busy && <p role="status">Inspecting page layout…</p>}
      {error && <p role="alert" className="code-preview-error">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      {report && <>
        <dl>
          {layout(report).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {report.overflow.length > 0 && (
          <details>
            <summary>Elements outside the horizontal viewport</summary>
            <ul>
              {report.overflow.map(({ tag, left, right }, index) => (
                <li key={index}><code>{`<${tag}>`}</code> {left} to {right} px</li>
              ))}
            </ul>
          </details>
        )}
        <p>{scanSummary(report)}</p>
      </>}
    </section>
  );
}
