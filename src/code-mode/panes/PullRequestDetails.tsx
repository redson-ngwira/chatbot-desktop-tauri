import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, X } from 'lucide-react';
import { codePullRequestDetails } from '../bridge/ports/versioning.ts';
import type { PullRequestDetails as Details } from '../bridge/shapes/versioning.ts';

type LoadState = { details: Details } | { error: string } | null;

function titleCase(value: string): string {
  const text = value.toLowerCase().replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function PullRequestDetails({ root, repository, number, onBrowse, onClose }: {
  root: string;
  repository: string;
  number: number;
  onBrowse: () => void;
  onClose: () => void;
}) {
  const [result, setResult] = useState<LoadState>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(null);
    void codePullRequestDetails({ root, repository, number }).then(
      (details) => { if (active) setResult({ details }); },
      (error: unknown) => { if (active) setResult({ error: String(error) }); },
    );
    return () => { active = false; };
  }, [root, repository, number, revision]);

  const details = result && 'details' in result ? result.details : undefined;
  const hasChecks = details && (details.checksSucceeded + details.checksFailed + details.checksPending > 0);
  return (
    <section className="brw-pr-form" aria-label={`Pull request #${number}`}>
      <header className="brw-pr-actions">
        <strong>Pull request #{number}</strong>
        <button type="button" className="rp-icon-btn" aria-label="Refresh details" disabled={!result}
          onClick={() => setRevision((value) => value + 1)}><RefreshCw size={14} /></button>
        <button type="button" className="rp-icon-btn" aria-label="Close details" onClick={onClose}><X size={14} /></button>
      </header>
      {!result ? <p role="status">Loading pull request details…</p> : null}
      {result && 'error' in result ? <p role="alert">{result.error}</p> : null}
      {details ? <>
        <h3>{details.title}</h3>
        <p>{details.isDraft && details.state === 'OPEN' ? 'Draft' : titleCase(details.state)}
          {details.author ? ` · ${details.author}` : ''}
          {details.reviewDecision ? ` · ${titleCase(details.reviewDecision)}` : ''}</p>
        <p>{details.changedFiles} files changed · +{details.additions} −{details.deletions}</p>
        <p>{hasChecks
          ? `Checks · ${details.checksSucceeded} passed · ${details.checksFailed} failed · ${details.checksPending} pending`
          : 'No checks reported'}</p>
        {details.body ? <div className="brw-pr-description">{details.body}</div> : null}
      </> : null}
      <button type="button" className="rp-btn" onClick={onBrowse}>
        <ExternalLink size={14} /> Open on GitHub
      </button>
    </section>
  );
}
