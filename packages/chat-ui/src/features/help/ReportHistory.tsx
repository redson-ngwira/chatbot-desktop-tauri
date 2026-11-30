import { useEffect, useState } from 'react';
import { supportAPI } from './api';
import type { SupportReport } from './types';
export default function ReportHistory({ refresh }: { refresh: number }) {
  const [reports, setReports] = useState<SupportReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    supportAPI
      .reports(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setReports(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh, attempt]);
  async function remove(id: string) {
    if (removing) return;
    setRemoving(id);
    setError('');
    try {
      await supportAPI.remove(id);
      setReports((previous) => previous.filter((report) => report.id !== id));
      setConfirm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRemoving(null);
    }
  }
  return (
    <section className="help-report-history">
      <h3>Your saved reports</h3>
      <p>
        Showing your latest 30 reports. “Saved” means stored in this workspace, not reviewed or
        resolved.
      </p>
      {loading && <p role="status">Loading reports…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      )}
      {!loading && !error && !reports.length && <p>No reports saved yet.</p>}
      {!loading &&
        reports.map((report) => (
          <article key={report.id}>
            <details>
              <summary>
                <strong>{report.title}</strong>
                <span>Saved · {new Date(report.createdAt).toLocaleDateString()}</span>
              </summary>
              <p className="help-report-details">{report.details}</p>
              <small>Reference: {report.id}</small>
              {report.diagnostics && (
                <p>
                  Platform: {report.diagnostics.platform}; window: {report.diagnostics.viewport}
                </p>
              )}
            </details>
            {confirm === report.id ? (
              <div className="help-report-remove">
                <span>Permanently remove this report?</span>
                <button disabled={!!removing} onClick={() => void remove(report.id)}>
                  {removing === report.id ? 'Removing…' : 'Remove report'}
                </button>
                <button disabled={!!removing} onClick={() => setConfirm(null)}>
                  Keep
                </button>
              </div>
            ) : (
              <button className="help-report-delete" onClick={() => setConfirm(report.id)}>
                Remove
              </button>
            )}
          </article>
        ))}
    </section>
  );
}
