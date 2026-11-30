import { useEffect, useState } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';
import { pluginAPI } from './api';
import { hasServerFeature } from '../../shared/lib/client';
import type { PluginAction } from './types';
import PluginActionArguments from './PluginActionArguments';
import PluginResult from './PluginResult';
export default function PluginActions({
  userId,
  conversationId,
  busy,
  onUse,
}: {
  userId?: string;
  conversationId?: string;
  busy: boolean;
  onUse: (action: PluginAction) => void;
}) {
  const [data, setData] = useState<{
      owner?: string;
      conversation?: string;
      items: PluginAction[];
    }>({ items: [] }),
    [error, setError] = useState(''),
    [working, setWorking] = useState(''),
    [version, setVersion] = useState(0);
  useEffect(() => {
    if (!userId || !conversationId || !hasServerFeature('plugins')) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (document.visibilityState === 'hidden') {
        timer = setTimeout(load, 5000);
        return;
      }
      try {
        const items = await pluginAPI.actions(conversationId, abort.signal);
        if (!abort.signal.aborted) {
          setData({ owner: userId, conversation: conversationId, items });
          setError('');
        }
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(load, busy ? 4000 : 15000);
      }
    };
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [userId, conversationId, busy, version]);
  const items = data.owner === userId && data.conversation === conversationId ? data.items : [];
  const decide = async (action: PluginAction, decision: 'approve' | 'reject') => {
    if (working) return;
    setWorking(action.id);
    setError('');
    try {
      const value = await pluginAPI.decide(action.id, decision);
      setData((p) => ({ ...p, items: p.items.map((a) => (a.id === value.id ? value : a)) }));
    } catch (e) {
      setError((e as Error).message);
      setVersion((v) => v + 1);
    } finally {
      setWorking('');
    }
  };
  if (!items.length && !error) return null;
  return (
    <section className="plugin-action-list" aria-label="Connected app actions">
      {items.map((action) => (
        <article key={action.id} className={`plugin-action-card ${action.status}`}>
          <header>
            <ShieldCheck size={17} />
            <strong>{action.pluginName}</strong>
            <span>
              {action.status === 'pending'
                ? 'Needs approval'
                : action.status === 'complete'
                  ? 'Completed'
                  : action.status}
            </span>
          </header>
          <p>{action.tool.replace(/_/g, ' ')}</p>
          <PluginActionArguments action={action} />
          {action.status === 'complete' && action.result ? (
            <PluginResult result={action.result} />
          ) : (
            action.result && (
              <details>
                <summary>Execution details</summary>
                <pre>{action.result}</pre>
              </details>
            )
          )}
          {action.status === 'pending' && (
            <div>
              <button
                className="primary-button"
                disabled={!!working}
                onClick={() => void decide(action, 'approve')}
              >
                <Check size={14} />
                {working === action.id
                  ? 'Working…'
                  : action.tool === 'send_message'
                    ? 'Approve and send'
                    : 'Approve once'}
              </button>
              <button
                className="secondary-button"
                disabled={!!working}
                onClick={() => void decide(action, 'reject')}
              >
                <X size={14} />
                Reject
              </button>
            </div>
          )}
          {action.status === 'complete' && (
            <button className="plugin-use-result" disabled={busy} onClick={() => onUse(action)}>
              Use result in chat
            </button>
          )}
          {action.status === 'unknown' && (
            <p className="plugin-help">
              Check the external service before retrying. This action will not run again
              automatically.
            </p>
          )}
        </article>
      ))}
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={() => setVersion((v) => v + 1)}>Refresh actions</button>
        </p>
      )}
    </section>
  );
}
