'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUp, Shield, Square } from 'lucide-react';
import { defaultModel } from '../../../shared/lib/models';
import type { Session } from '../../../shared/types';
import { clientFetch } from '../../../shared/lib/client';
import MarkdownContent from '../rendering/MarkdownContent';
import './ephemeral.css';

type Turn = { role: 'user' | 'assistant'; content: string };
type Props = {
  mode: 'guest' | 'temporary';
  model?: string;
  initialDraft?: string;
  canSend?: boolean;
  onLogin?: () => void;
  onClose?: () => void;
};

export default function EphemeralChat({ mode, model, initialDraft = '', canSend = true, onLogin, onClose }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState(initialDraft);
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [fallbackModel, setFallbackModel] = useState('');
  const [modelError, setModelError] = useState('');
  const activeModel = model || fallbackModel;
  const ready = canSend && (mode === 'guest' || !!activeModel);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(0);
  const [locked, setLocked] = useState(false);
  const request = useRef<AbortController | null>(null);
  const tail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode !== 'guest' || !canSend) return;
    const controller = new AbortController();
    void clientFetch('/api/chat/ephemeral', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const options = (await response.json()) as { guest: boolean; guestLimit: number };
        if (!controller.signal.aborted) {
          setLimit(options.guest ? options.guestLimit : 0);
          setLocked(!options.guest);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLocked(true);
      });
    return () => controller.abort();
  }, [canSend, mode]);
  useEffect(() => {
    if (mode !== 'temporary' || model || !canSend) return;
    const controller = new AbortController();
    void clientFetch('/api/session', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const session = await response.json() as Session;
        const selected = defaultModel(session);
        if (!session.user || !selected) throw new Error();
        if (!controller.signal.aborted) setFallbackModel(selected);
      })
      .catch(() => {
        if (!controller.signal.aborted) setModelError('Sign in and choose an available model to start.');
      });
    return () => controller.abort();
  }, [canSend, mode, model]);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (turns.length || pending) tail.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, pending]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready || (mode === 'guest' && !limit)) return;
    if (request.current || !draft.trim() || locked) return;
    const input = draft.trim();
    if (new TextEncoder().encode(input).length > 6000) {
      setError('Keep this message under 6 KB.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setPending(input);
    setError('');
    const history = [...turns.slice(-10), { role: 'user', content: input } satisfies Turn];
    while (
      history.length > 1 &&
      history.reduce((sum, turn) => sum + new TextEncoder().encode(turn.content).length, 0) > 18000
    ) {
      history.splice(0, 2);
    }
    try {
      const response = await clientFetch('/api/chat/ephemeral', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ mode, model: activeModel, messages: history }),
      });
      const reply = (await response.json()) as { content?: string; error?: string };
      if (!response.ok || !reply.content) {
        if (mode === 'guest' && [401, 429].includes(response.status)) setLocked(true);
        throw new Error(reply.error || 'The reply could not be completed.');
      }
      const content = reply.content;
      if (!controller.signal.aborted) {
        setTurns((previous) => [
          ...previous,
          { role: 'user', content: input },
          { role: 'assistant', content },
        ]);
        setDraft('');
        if (mode === 'guest' && turns.length / 2 + 1 >= limit) setLocked(true);
      }
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(failure instanceof Error ? failure.message : 'The reply could not be completed.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
        setPending('');
      }
    }
  }

  return (
    <section
      className={`ephemeral-chat ${mode === 'temporary' ? 'ephemeral-temporary' : ''}`}
      aria-label={mode === 'guest' ? 'Guest chat' : 'Temporary chat'}
    >
      {mode === 'temporary' && (
        <header className="ephemeral-header">
          <span><Shield size={16} aria-hidden /> Temporary chat</span>
          {onClose ? <button type="button" onClick={onClose}><ArrowLeft size={15} aria-hidden /> Leave</button>
            : <a href="/"><ArrowLeft size={15} aria-hidden /> Back to Redchats</a>}
        </header>
      )}
      {mode === 'temporary' && !turns.length && !pending && (
        <div className="ephemeral-intro">
          <h1>Start a temporary chat</h1>
          <p>Messages are sent to your selected model. This chat stays out of history and doesn’t use saved memory.</p>
        </div>
      )}
      {(turns.length > 0 || pending) && (
        <div className="ephemeral-transcript">
          {turns.map((turn, index) => (
            <article
              key={index}
              className={turn.role === 'user' ? 'ephemeral-user' : 'ephemeral-answer'}
            >
              {turn.role === 'user' ? turn.content : <MarkdownContent content={turn.content} />}
            </article>
          ))}
          {pending && (
            <>
              <article className="ephemeral-user">{pending}</article>
              <p className="ephemeral-status" role="status">Waiting for a reply…</p>
            </>
          )}
          <div ref={tail} />
        </div>
      )}
      {(error || (!activeModel && modelError)) && (
        <p role="alert" className="ephemeral-note">
          {error || modelError}
        </p>
      )}
      {mode === 'guest' && locked ? (
        <div className="ephemeral-note">
          <button type="button" className="primary-button" onClick={onLogin}>
            Sign in to continue
          </button>
        </div>
      ) : (
        <form onSubmit={(event) => void send(event)} className="ephemeral-composer">
          <textarea
            aria-label="Your message"
            placeholder="Ask anything"
            rows={1}
            value={draft}
            disabled={busy || (mode === 'guest' && !limit)}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {busy ? (
            <button
              type="button"
              aria-label="Stop"
              className="ephemeral-send"
              onClick={() => request.current?.abort()}
            >
              <Square size={15} />
            </button>
          ) : (
            <button aria-label="Send" className="ephemeral-send" disabled={!ready || (mode === 'guest' && !limit) || !draft.trim()}>
              <ArrowUp size={18} />
            </button>
          )}
        </form>
      )}
    </section>
  );
}
