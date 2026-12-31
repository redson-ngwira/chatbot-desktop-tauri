import { useEffect, useRef, useState } from 'react';
import { hasServerFeature } from '../../shared/lib/client';
import ActionCard from './review/ActionCard';
import { decide, loadReviews, sameProposal, type Review, type Scope } from './review/actions';

interface Options {
  busy: boolean;
  onUse?: (item: Review) => void;
  onChange?: () => void;
}

export default function PluginActions({ userId, conversationId, ...props }: Options & {
  userId?: string; conversationId?: string;
}) {
  if (!userId || !conversationId || !hasServerFeature('plugins')) return null;
  return <ActionList key={userId + ':' + conversationId} conversationId={conversationId} {...props} />;
}

export function ActionList({ conversationId, runId, busy, onUse, onChange }: Options & Scope) {
  const [items, setItems] = useState<Review[]>();
  const [confirming, setConfirming] = useState<Review>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState('');
  const [revision, setRevision] = useState(0);
  const lock = useRef(false);
  const active = useRef(false);
  const generation = useRef(0);
  const scoped = hasServerFeature('scoped-action-review');

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (working) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      clearTimeout(timer);
      if (document.hidden || lock.current) return;
      const ticket = ++generation.current;
      try {
        const next = await loadReviews({ conversationId, runId }, scoped, abort.signal);
        if (abort.signal.aborted || ticket !== generation.current) return;
        setItems(next);
        setConfirming(prior => prior && next.some(item => sameProposal(item, prior)) ? prior : undefined);
        setError('');
        if (busy || runId || next.some(item => ['pending', 'running'].includes(item.status))) {
          timer = setTimeout(load, busy ? 4000 : 12000);
        }
      } catch (reason) {
        if (abort.signal.aborted || ticket !== generation.current) return;
        setConfirming(undefined);
        setError(reason instanceof Error ? reason.message : 'Could not load actions.');
      }
    };
    void load();
    document.addEventListener('visibilitychange', load);
    return () => {
      abort.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [conversationId, runId, busy, scoped, revision, working]);

  async function submit(item: Review, choice: 'approve' | 'reject') {
    if (lock.current || error || !items?.includes(item) ||
        (choice === 'approve' && (!confirming || !sameProposal(item, confirming)))) return;
    lock.current = true;
    ++generation.current;
    setWorking(item.id);
    setConfirming(undefined);
    setNotice('');
    try {
      const receipt = await decide({ conversationId, runId }, item, choice);
      if (!active.current) return;
      setItems(previous => previous?.map(row => row.id === item.id ? receipt : row));
      if (runId) setNotice(receipt.status === 'complete' ? 'The plugin confirmed the action.' :
        receipt.status === 'rejected' ? 'Action declined.' : 'Check the connected account before continuing.');
    } catch {
      if (!active.current) return;
      setItems(previous => previous?.filter(row => row.id !== item.id));
      setNotice('Decision unconfirmed. Check the connected account before trying again.');
    } finally {
      lock.current = false;
      if (active.current) {
        setWorking('');
        setRevision(value => value + 1);
        onChange?.();
      }
    }
  }

  if (!runId && !items?.length && !error && !notice) return null;
  return <section className="plugin-action-list" aria-label="Connected app actions">
    {notice && <p role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}{' '}
      <button type="button" onClick={() => setRevision(value => value + 1)}>Refresh actions</button>
    </p>}
    {runId && !items && !error && <p role="status">Loading approvals…</p>}
    {runId && !items?.length && items && !error && !notice && <p>No actions need approval.</p>}
    {items?.map(item => <ActionCard key={item.id} item={item} busy={busy}
      working={working === item.id} disabled={!!working || !!error}
      confirming={!!confirming && sameProposal(item, confirming)}
      onReview={setConfirming} onDecide={submit} onUse={onUse} />)}
  </section>;
}
