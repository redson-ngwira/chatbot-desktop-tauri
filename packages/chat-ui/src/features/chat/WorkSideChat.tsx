import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { api, post } from '../../shared/lib/api';
import MarkdownContent from './rendering/MarkdownContent';

export default function WorkSideChat({
  conversationId,
  model,
  onClose,
}: {
  conversationId: string;
  model: string;
  onClose: () => void;
}) {
  const [turns, setTurns] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
    return () => request.current?.abort();
  }, []);

  useEffect(() => {
    const transcript = end.current?.parentElement;
    if (transcript) transcript.scrollTop = transcript.scrollHeight;
  }, [turns, pending]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setPending(text);
    const recent = turns.slice(-8);
    const encoder = new TextEncoder();
    while (encoder.encode(recent.join('') + text).length > 32_000 && recent.length)
      recent.splice(0, 2);
    try {
      const result = await api<{ reply: string }>(
        `/conversations/${encodeURIComponent(conversationId)}/work/side-chat`,
        { ...post({ model, turns: [...recent, text] }), signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setTurns((existing) => [...existing, text, result.reply]);
      setQuestion('');
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : 'Couldn’t send the side question.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setPending('');
        input.current?.focus();
      }
    }
  }

  return (
    <aside
      className="work-side-chat"
      aria-label="Work side chat"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header>
        <h2>Side chat</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="Close side chat"
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      <div className="work-side-chat-messages" role="log" aria-label="Side conversation">
        {turns.length === 0 && !pending && (
          <p>
            Ask about the main conversation while Work continues. Closing this panel clears the side
            chat.
          </p>
        )}
        {turns.map((turn, index) =>
          index % 2 === 0 ? (
            <p className="work-side-question" key={index}>
              {turn}
            </p>
          ) : (
            <MarkdownContent key={index} content={turn} showSourceDetails={false} />
          ),
        )}
        {pending && <p className="work-side-question">{pending}</p>}
        {pending && <p role="status">Thinking…</p>}
        {error && <p role="alert">{error}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(event) => void send(event)}>
        <input
          ref={input}
          aria-label="Ask a side question"
          placeholder="Ask a side question…"
          maxLength={4000}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          readOnly={!!pending}
        />
        <button
          type="submit"
          className="icon-button"
          aria-label="Send side question"
          disabled={!!pending || !question.trim()}
        >
          <ArrowUp size={18} aria-hidden />
        </button>
      </form>
    </aside>
  );
}
