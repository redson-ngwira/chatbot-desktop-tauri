import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { actionLabel } from '../PluginActionArguments';
import PluginResult from '../PluginResult';
import { readResult, type Review } from './actions';

function Result({ item }: { item: Review }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(item.result);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open || text !== undefined) return;
    const request = new AbortController();
    setError(false);
    void readResult(item, request.signal).then(value => {
      if (!request.signal.aborted) setText(value);
    }).catch(() => {
      if (!request.signal.aborted) setError(true);
    });
    return () => request.abort();
  }, [open, item, text]);
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>View result</summary>
      {open && (text !== undefined
        ? (text ? <PluginResult result={text} /> : <p>The app returned no text.</p>)
        : error ? <p role="alert">Couldn’t load the result. Reopen to try again.</p>
          : <p role="status">Loading result…</p>)}
    </details>
  );
}

const labels: Record<string, string> = {
  pending: 'Needs approval', running: 'In progress', complete: 'Completed',
  expired: 'Expired', rejected: 'Declined', unknown: 'Result unconfirmed', failed: 'Failed',
};

export default function ActionCard({ item, confirming, working, disabled, busy, onReview, onDecide, onUse }: {
  item: Review;
  confirming: boolean;
  working: boolean;
  disabled: boolean;
  busy: boolean;
  onReview: (item?: Review) => void;
  onDecide: (item: Review, choice: 'approve' | 'reject') => void;
  onUse?: (item: Review) => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (item.status !== 'pending') return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, item.expiresAt - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [item.status, item.expiresAt]);
  const status = item.status === 'pending' && item.expiresAt <= now ? 'expired' : item.status;
  return (
    <article className={'plugin-action-card ' + status}>
      <header>
        <ShieldCheck size={17} />
        <strong><bdi>{item.pluginName}</bdi></strong>
        <span role="status">{working ? 'Recording decision…' : labels[status]}</span>
      </header>
      <p className="plugin-action-title">{actionLabel(item.tool)}</p>
      {status === 'pending' && <>
        <code className="action-operation">{item.tool}</code>
        <pre className="action-arguments" tabIndex={0} aria-label="Exact action arguments" dir="ltr">{item.argumentsText}</pre>
        {confirming && <p role="status">Run this operation once in the connected account?</p>}
        <div className="action-choices">
          {confirming ? <>
            <button type="button" className="secondary-button" disabled={disabled}
              onClick={() => onReview()}>Go back</button>
            <button type="button" className="primary-button" disabled={disabled}
              onClick={() => onDecide(item, 'approve')}>Approve once</button>
          </> : <>
            <button type="button" className="primary-button" disabled={disabled}
              onClick={() => onReview(item)}>Review approval</button>
            <button type="button" className="secondary-button" disabled={disabled}
              onClick={() => onDecide(item, 'reject')}>Decline</button>
          </>}
        </div>
      </>}
      {status === 'unknown' && <p>Check the connected account before trying again.</p>}
      {status === 'failed' && item.result && <p>{item.result}</p>}
      {status === 'complete' && <>
        {(!item.workRunId || item.result !== undefined) && <Result item={item} />}
        {onUse && !item.workRunId && (
          <button type="button" className="plugin-use-result" disabled={busy || disabled}
            onClick={() => onUse(item)}>Draft a follow-up</button>
        )}
      </>}
    </article>
  );
}
