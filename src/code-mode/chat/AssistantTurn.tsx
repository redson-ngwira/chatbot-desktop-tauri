import { useState } from 'react';
import { Check, Copy, GitFork, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import ThoughtRow from './ThoughtRow.tsx';
import MarkdownText from './MarkdownText.tsx';

type AssistantMessage = Extract<ChatMessage, { kind: 'assistant' }>;

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea fallback */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function AssistantTurn({
  message,
  timeLabel,
}: {
  message: AssistantMessage;
  timeLabel?: string;
}) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const [copied, setCopied] = useState(false);

  const onCopy = () => {
    void copyText(message.text).then((ok) => {
      if (ok) {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }
    });
  };

  return (
    <div>
      {message.thoughtLabel ? <ThoughtRow label={message.thoughtLabel} /> : null}
      <MarkdownText text={message.text} />
      <div className="cm-feedback">
        <button
          type="button"
          aria-label="Good response"
          aria-pressed={vote === 'up'}
          onClick={() => setVote(vote === 'up' ? null : 'up')}
        >
          <ThumbsUp size={14} aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Bad response"
          aria-pressed={vote === 'down'}
          onClick={() => setVote(vote === 'down' ? null : 'down')}
        >
          <ThumbsDown size={14} aria-hidden />
        </button>
        <button type="button" aria-label={copied ? 'Copied' : 'Copy'} onClick={onCopy}>
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        </button>
        <button type="button" aria-label="Branch from here" title="Branch from here">
          <GitFork size={14} aria-hidden />
        </button>
        {timeLabel ? <time>{timeLabel}</time> : null}
      </div>
    </div>
  );
}
