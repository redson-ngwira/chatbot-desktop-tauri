import { useState } from 'react';
import { Check, ChevronDown, Copy, GitFork, ThumbsDown, ThumbsUp } from 'lucide-react';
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
  onOpenCanvas,
  onBranch,
  variant = 'default',
}: {
  message: AssistantMessage;
  timeLabel?: string;
  /** Opens the Canvas pane from a `canvas:` markdown link, when wired. */
  onOpenCanvas?: () => void;
  /** Branches the conversation (host session fork), when wired. */
  onBranch?: () => void;
  /**
   * Side-chat feedback row (screenshot 01_17_52): "How did the agent
   * do?" precedes the vote icons and there is no fork button.
   */
  variant?: 'default' | 'sidechat';
}) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  const [copied, setCopied] = useState(false);
  const [workedOpen, setWorkedOpen] = useState(false);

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
      {message.workedLabel ? (
        <>
          <button
            type="button"
            className="cm-worked"
            aria-expanded={workedOpen}
            onClick={() => setWorkedOpen((v) => !v)}
          >
            Worked for {message.workedLabel}
            <ChevronDown size={13} className="cm-worked-chevron" data-open={workedOpen || undefined} aria-hidden />
          </button>
          {workedOpen ? (
            <div className="cm-worked-detail">
              {message.thoughtLabel ? `${message.thoughtLabel} · ` : ''}
              {message.workedLabel}
            </div>
          ) : null}
        </>
      ) : null}
      {message.thoughtLabel ? (
        <ThoughtRow label={message.thoughtLabel} body={message.thoughtBody} />
      ) : null}
      <MarkdownText text={message.text} onOpenCanvas={onOpenCanvas} />
      <div className="cm-feedback">
        {variant === 'sidechat' ? (
          <span className="cm-feedback-prompt">How did the agent do?</span>
        ) : null}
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
        {variant === 'default' ? (
          <button
            type="button"
            aria-label="Branch from here"
            title={onBranch ? 'Branch from here' : 'Branching is not wired in this surface'}
            disabled={!onBranch}
            onClick={onBranch}
          >
            <GitFork size={14} aria-hidden />
          </button>
        ) : null}
        {timeLabel ? <time>{timeLabel}</time> : null}
      </div>
    </div>
  );
}
