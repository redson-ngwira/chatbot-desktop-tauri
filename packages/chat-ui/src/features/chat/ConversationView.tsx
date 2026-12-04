import { Fragment, lazy, Suspense, type ReactNode } from 'react';
import type { RefObject } from 'react';
import ResponseActivity from './ResponseActivity';
import type { Message } from '../../shared/types';
const MessageView = lazy(() => import('./MessageView'));
interface Props {
  messages: Message[];
  conversationId?: string;
  busy: boolean;
  chatStreaming?: boolean;
  work?: { assistantId?: string; panel: ReactNode };
  readOnly?: boolean;
  trimmed: boolean;
  handoffBusy?: boolean;
  canSpeak: boolean;
  highlightedID?: string;
  bottomRef?: RefObject<HTMLDivElement | null>;
  onRetry?: () => void;
  onContinue?: () => void;
  onEdit: (message: Message) => void;
  onHistory: (message: Message) => void;
  onFork: (message: Message) => void;
  onWorkDraft?: (message: Message) => void;
  onContextHandoff?: () => void;
}
export default function ConversationView({
  messages,
  conversationId,
  busy,
  chatStreaming = busy,
  work,
  readOnly = false,
  trimmed,
  handoffBusy,
  canSpeak,
  highlightedID,
  bottomRef,
  onRetry,
  onContinue,
  onEdit,
  onHistory,
  onFork,
  onWorkDraft,
  onContextHandoff,
}: Props) {
  const workReplyIndex = work?.assistantId
    ? messages.findIndex(({ id }) => id === work.assistantId)
    : -1;
  let turnStart = workReplyIndex;
  while (turnStart > 0 && messages[turnStart - 1].role === 'assistant') turnStart--;
  const contextTrimmed =
    trimmed ||
    [...messages].reverse().find((message) => message.role === 'assistant')?.meta?.contextTrimmed;
  function hasOutput(message: Message) {
    return Boolean(
      message.content.trim() ||
      message.attachments?.length ||
      message.meta?.sources?.length ||
      message.meta?.presentation ||
      message.meta?.images?.length ||
      message.meta?.pluginDraft,
    );
  }
  return (
    <div className="conversation">
      <Suspense fallback={<div className="loading-chat">Loading conversation…</div>}>
        {messages.map((m, i) => {
          const workReply = i === workReplyIndex;
          const emptyAttempt =
            i >= turnStart &&
            i < workReplyIndex &&
            m.role === 'assistant' &&
            (m.status === 'error' || m.status === 'stopped') &&
            !hasOutput(m);
          if (emptyAttempt && highlightedID !== m.id) return null;
          return (
            <Fragment key={m.id}>
              {workReply && work?.panel}
              {(!workReply || hasOutput(m) || highlightedID === m.id) && (
                <MessageView
                  message={m}
                  workReply={workReply}
                  conversationId={conversationId}
                  readOnly={readOnly}
                  canSpeak={canSpeak}
                  highlighted={highlightedID === m.id}
                  last={i === messages.length - 1}
                  busy={busy || readOnly}
                  onRetry={onRetry}
                  onEdit={() => onEdit(m)}
                  onHistory={() => onHistory(m)}
                  onFork={() => onFork(m)}
                  onContinue={onContinue}
                  onWorkDraft={onWorkDraft && m.role === 'assistant' ? () => onWorkDraft(m) : undefined}
                />
              )}
            </Fragment>
          );
        })}
      </Suspense>
      {workReplyIndex < 0 && work?.panel}
      {chatStreaming && messages.at(-1)?.status !== 'streaming' && <ResponseActivity />}
      {contextTrimmed && (
        <div className="context-note">
          <span>Some earlier messages or source material may be outside the model’s context. Your conversation is still saved.</span>
          {onContextHandoff && (
            <button type="button" onClick={onContextHandoff} disabled={busy || handoffBusy}>
              {handoffBusy ? 'Preparing summary…' : 'Continue in a new chat with a summary'}
            </button>
          )}
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
