import { useState } from 'react';
import { AlertTriangle, Check, Copy, GitFork, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import ThoughtRow from './ThoughtRow.tsx';
import MarkdownText from './MarkdownText.tsx';
import './toolCall.css';
import { castVote, defaultVoteStorage, loadVote, type FeedbackVote } from './feedbackStore.ts';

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
  sessionId,
  timeLabel,
  showFeedback = true,
  onOpenCanvas,
  onBranch,
  showUsageBanner = false,
  resumeText = null,
  onResume,
  variant = 'default',
}: {
  message: AssistantMessage;
  /** Session key for the locally persisted vote (absent = in-memory only). */
  sessionId?: string | null;
  timeLabel?: string;
  /**
   * Feedback row (vote/copy/fork/time). Cursor shows it only under a
   * completed answer — never under intermediate thought segments or
   * live fragments — so MessageList enables it for the last reply.
   */
  showFeedback?: boolean;
  /** Opens the Canvas pane from a `canvas:` markdown link with its target. */
  onOpenCanvas?: (file?: string) => void;
  /** Branches the conversation (host session fork), when wired. */
  onBranch?: () => void;
  /** Trailing usage-limit cut-off (usageLimit.ts): show the inline banner. */
  showUsageBanner?: boolean;
  /** Last user text to resend from the banner Resume button. */
  resumeText?: string | null;
  /** Resends `resumeText` (host send threaded from CodeApp); absent = disabled Resume. */
  onResume?: (text: string) => void;
  /**
   * Side-chat feedback row (screenshot 01_17_52): "How did the agent
   * do?" precedes the vote icons and there is no fork button.
   */
  variant?: 'default' | 'sidechat';
}) {
  const [vote, setVote] = useState<FeedbackVote | null>(() =>
    sessionId ? loadVote(defaultVoteStorage(), sessionId, message.id) : null);
  const [copied, setCopied] = useState(false);
  const [workedOpen, setWorkedOpen] = useState(false);

  const onVote = (next: FeedbackVote): void => {
    setVote(vote === next ? null : next);
    if (sessionId) castVote(defaultVoteStorage(), sessionId, message.id, next);
  };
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
            <span className="cm-worked-chevron" data-open={workedOpen || undefined} aria-hidden="true">⌄</span>
          </button>
          {workedOpen ? (
            <div className="cm-worked-detail">
              {/* The thought body renders in its own ThoughtRow below;
                  repeating it here showed the same text twice. */}
              {message.thoughtLabel ?? `Worked for ${message.workedLabel}`}
            </div>
          ) : null}
        </>
      ) : null}
      {message.thoughtLabel || message.thoughtBody ? (
        <ThoughtRow
          label={message.thoughtLabel ?? 'Thinking'}
          body={message.thoughtBody}
        />
      ) : null}
      <MarkdownText text={message.text} onOpenCanvas={onOpenCanvas} />
      {showUsageBanner ? (
        <div className="cm-usage-banner" role="status">
          <span className="cm-usage-banner-icon" aria-hidden>
            <AlertTriangle size={14} aria-hidden />
          </span>
          <span className="cm-usage-banner-text">
            Usage limit reached — the turn was cut off. Resume resends your last message.
          </span>
          <button
            type="button"
            className="cm-usage-resume"
            disabled={!onResume || !resumeText}
            title={!onResume || !resumeText ? 'Resume is not available in this surface' : undefined}
            onClick={() => {
              if (onResume && resumeText) onResume(resumeText);
            }}
          >
            Resume
          </button>
        </div>
      ) : null}
      {showFeedback ? (
      <div className="cm-feedback">
        {variant === 'sidechat' ? (
          <span className="cm-feedback-prompt">How did the agent do?</span>
        ) : null}
        <button
          type="button"
          aria-label="Good response"
          aria-pressed={vote === 'up'}
          onClick={() => onVote('up')}
        >
          <ThumbsUp size={14} aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Bad response"
          aria-pressed={vote === 'down'}
          onClick={() => onVote('down')}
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
      ) : null}
    </div>
  );
}
