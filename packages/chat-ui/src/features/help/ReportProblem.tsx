import { useRef, useState } from 'react';
import { supportAPI } from './api';
import type { ReportCategory, SupportReport } from './types';
export default function ReportProblem({ onSaved }: { onSaved: (report: SupportReport) => void }) {
  const [category, setCategory] = useState<ReportCategory>('bug');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<SupportReport | null>(null);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const inFlight = useRef(false);
  const diagnostics = {
    platform: (globalThis.navigator?.platform ?? '').slice(0, 128),
    viewport: `${innerWidth} × ${innerHeight}`,
  };
  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const input = {
        category,
        title: title.trim(),
        details: details.trim(),
        ...(includeDiagnostics ? { diagnostics } : {}),
      };
      const fingerprint = JSON.stringify(input);
      let activeRequest = request.current;
      if (!activeRequest || activeRequest.fingerprint !== fingerprint) {
        activeRequest = { fingerprint, id: crypto.randomUUID().replaceAll('-', '') };
        request.current = activeRequest;
      }
      const report = await supportAPI.save({ ...input, requestId: activeRequest.id });
      setSaved(report);
      onSaved(report);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (saved)
    return (
      <div className="help-report-saved" role="status">
        <h3>Report saved</h3>
        <p>Your report is stored in this workspace. No support email has been sent.</p>
        <dl>
          <dt>Reference</dt>
          <dd>{saved.id}</dd>
          <dt>Title</dt>
          <dd>{saved.title}</dd>
        </dl>
        <button
          className="secondary-button"
          onClick={() => {
            setSaved(null);
            setTitle('');
            setDetails('');
            setIncludeDiagnostics(false);
            request.current = null;
          }}
        >
          Write another report
        </button>
      </div>
    );
  return (
    <form
      className="form-stack help-report-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p>
        Describe what happened and what you expected. Reports are saved to this workspace; automatic
        email delivery and support response times are not configured.
      </p>
      <label>
        Category
        <select
          value={category}
          disabled={busy}
          onChange={(event) => setCategory(event.target.value as ReportCategory)}
        >
          <option value="bug">Something is broken</option>
          <option value="account">Account problem</option>
          <option value="feedback">Product feedback</option>
        </select>
      </label>
      <label>
        Title
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          minLength={5}
          maxLength={120}
          required
          disabled={busy}
        />
      </label>
      <label>
        Details
        <textarea
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          rows={7}
          minLength={20}
          maxLength={6000}
          required
          disabled={busy}
          placeholder="Steps to reproduce, expected behavior and what you actually saw…"
        />
      </label>
      <p className="field-help">
        {details.length.toLocaleString()} / 6,000 characters. Do not include passwords, API keys or
        sensitive conversation content.
      </p>
      <label className="help-diagnostics">
        <input
          type="checkbox"
          checked={includeDiagnostics}
          disabled={busy}
          onChange={(event) => setIncludeDiagnostics(event.target.checked)}
        />
        <span>Include platform and window size</span>
      </label>
      {includeDiagnostics && (
        <p className="help-diagnostics-preview">
          Included: {diagnostics.platform || 'Unknown platform'}; {diagnostics.viewport}. No
          conversation text, cookies or provider keys are added automatically.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="primary-button"
        disabled={busy || title.trim().length < 5 || details.trim().length < 20}
      >
        {busy ? 'Saving…' : 'Save report'}
      </button>
    </form>
  );
}
