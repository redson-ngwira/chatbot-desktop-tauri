'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUp, Shield, Square } from 'lucide-react';
import { defaultModel } from '../../../shared/lib/models';
import type { Session } from '../../../shared/types';
import { clientFetch } from '../../../shared/lib/client';
import MarkdownContent from '../rendering/MarkdownContent';
import { deviceSpeech } from '../../voice/device';
import ReadAloud from '../../voice/ReadAloud';
import SpeechPlayer from '../../voice/SpeechPlayer';
import { playback, stopPlayback } from '../../voice/playback';
import './ephemeral.css';

type Turn = { role: 'user' | 'assistant'; content: string };
type Props = {
  mode: 'guest' | 'temporary';
  model?: string;
  initialDraft?: string;
  canSend?: boolean;
  onLogin?: () => void;
  onClose?: () => void;
  onDraft?: (value: string) => void;
  onSignup?: () => void;
};

export default function EphemeralChat({ mode, model, initialDraft = '', canSend = true, onLogin, onClose, onDraft, onSignup }: Props) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [localDraft, setLocalDraft] = useState(initialDraft);
  const draft = onDraft ? initialDraft : localDraft;
  const setDraft = onDraft ?? setLocalDraft;
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [fallbackModel, setFallbackModel] = useState('');
  const [modelError, setModelError] = useState('');
  const activeModel = model || fallbackModel;

  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ready = canSend && (mode === 'guest' ? !unavailable && !!remaining : !!activeModel);
  const field = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const tail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode !== 'guest') return;
    setUnavailable(false);
    setRemaining(null);
    const controller = new AbortController();
    void clientFetch('/api/chat/ephemeral', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const options = (await response.json()) as { guest: boolean; guestLimit: number; guestRemaining?: number };
        if (!controller.signal.aborted) {
          setRemaining(options.guest ? options.guestRemaining ?? options.guestLimit : null);
          setUnavailable(!options.guest);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      });
    return () => controller.abort();
  }, [attempt, mode]);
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
  useEffect(() => () => {
    request.current?.abort();
    if (playback.snapshot().id.startsWith('ephemeral-')) stopPlayback();
  }, []);
  useEffect(() => {
    if (turns.length || pending) tail.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, pending]);

  useEffect(() => {
    if (!draft && field.current) field.current.style.height = 'auto';
  }, [draft]);
  const exhausted = remaining === 0;
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    if (request.current || !draft.trim() || exhausted) return;
    const input = draft.trim();
    if (new TextEncoder().encode(input).length > 6000) {
      setError('Keep this message under 6 KB.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setPending(input);
    setDraft('');
    setError('');
    const history = [...turns.slice(-10), { role: 'user', content: input } satisfies Turn];
    while (
      history.length > 1 &&
      history.reduce((sum, turn) => sum + new TextEncoder().encode(turn.content).length, 0) > 18000
    ) {
      history.splice(0, 2);
    }
    let completed = false;
    try {
      const response = await clientFetch('/api/chat/ephemeral', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ mode, model: activeModel, messages: history }),
      });
      const reply = (await response.json()) as { content?: string; error?: string; code?: string; guestRemaining?: number };
      if (!response.ok || !reply.content) {
        if (mode === 'guest' && response.status === 429 &&
            (reply.code === 'guest_limit' || reply.error === 'Sign in to keep chatting.')) {
          setRemaining(0);
          return;
        }
        if (mode === 'guest' && (response.status === 401 || response.status === 503)) {
          setUnavailable(true);
          return;
        }
        throw new Error(reply.error || 'The reply could not be completed.');
      }
      const content = reply.content;
      if (!controller.signal.aborted) {
        completed = true;
        setTurns((previous) => [
          ...previous,
          { role: 'user', content: input },
          { role: 'assistant', content },
        ]);
        if (mode === 'guest') setRemaining(reply.guestRemaining ?? Math.max(0, (remaining ?? 1) - 1));
        setUnavailable(false);
      }
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(failure instanceof Error ? failure.message : 'The reply could not be completed.');
    } finally {
      if (request.current === controller) {
        if (!completed) setDraft(input);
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
      {mode === 'guest' && !turns.length && !pending && (
        <div className="guest-intro">
          <h1>What’s on your mind?</h1>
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
              {turn.role === 'assistant' && deviceSpeech() &&
                <ReadAloud id={`ephemeral-${mode}-${index}`} text={turn.content} />}
            </article>
          ))}
          {pending && (
            <>
              <article className="ephemeral-user">{pending}</article>
              <p className="ephemeral-status" role="status"><span className="reply-pulse" aria-hidden /> Thinking</p>
            </>
          )}
          <div ref={tail} />
        </div>
      )}
      <SpeechPlayer />
      {mode === 'guest' && remaining === null && !unavailable && canSend &&
        <p className="ephemeral-note" role="status">Connecting…</p>}
      {(error || (!activeModel && modelError)) && (
        <p role="alert" className="ephemeral-note">
          {error || modelError}{' '}
          {error && ready && draft.trim() && !busy && new TextEncoder().encode(draft.trim()).length <= 6000 &&
            <button className="text-link" type="button" onClick={() => field.current?.form?.requestSubmit()}>Try again</button>}
        </p>
      )}
      {mode === 'guest' && exhausted ? (
        <div className="ephemeral-note">
          <p>You’ve reached the guest limit. Sign in for more replies.</p>
          {onSignup && <button type="button" className="primary-button" onClick={onSignup}>Create account</button>}
          <button type="button" className="text-link" onClick={onLogin}>
            Log in
          </button>
        </div>
      ) : (
        <form onSubmit={(event) => void send(event)} className="ephemeral-composer">
          <textarea
            ref={field}
            aria-label="Your message"
            placeholder="Ask anything"
            rows={1}
            onInput={(event) => {
              const field = event.currentTarget;
              field.style.height = 'auto';
              field.style.height = field.scrollHeight + 'px';
            }}
            value={draft}
            disabled={busy}
            onChange={(event) => { setDraft(event.target.value); setError(''); }}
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
            <button aria-label="Send" className="ephemeral-send" disabled={!ready || !draft.trim()}>
              <ArrowUp size={18} />
            </button>
          )}
        </form>
      )}
      {mode === 'guest' && unavailable && !exhausted && (
        <p role="status" className="ephemeral-note">
          Guest chat is temporarily unavailable. Your draft is still here.{' '}
          <button type="button" className="text-link" onClick={() => setAttempt(n => n + 1)}>Retry</button>
        </p>
      )}
      {mode === 'guest' && !exhausted && !unavailable && remaining !== null && (
        <p className="ephemeral-note" aria-live="polite">
          {remaining} guest {remaining === 1 ? 'reply' : 'replies'} left · Guest chats aren’t saved.
        </p>
      )}
    </section>
  );
}
