import type { ChatMessage } from '../app/data.ts';
import AssistantTurn from './AssistantTurn.tsx';
import BrowserCard from './BrowserCard.tsx';
import CanvasCard from './CanvasCard.tsx';
import FilesChangedCard from './FilesChangedCard.tsx';
import PlanCard from './PlanCard.tsx';
import ToolRow from './ToolRow.tsx';
import UserBubble from './UserBubble.tsx';
import { lastAssistantIndex } from './messageListModel.ts';
import './chat.css';

export default function MessageList({
  messages,
  timeLabel,
  onReviewChanges,
  onOpenCanvas,
  onOpenBrowser,
  onBranch,
}: {
  messages: ChatMessage[];
  timeLabel?: string;
  /** Opens the Changes review pane from a files-changed card, when wired. */
  onReviewChanges?: () => void;
  /** Opens the Canvas pane from an artifact card or canvas: link, when wired. */
  onOpenCanvas?: () => void;
  /** Opens the Browser pane from a browser-artifact card, when wired. */
  onOpenBrowser?: () => void;
  /** Branches from an assistant message (host session fork), when wired. */
  onBranch?: () => void;
}) {
  // Empty state is owned by EmptyChat (CodeApp renders it instead of
  // the thread) — MessageList renders nothing until first message.
  if (messages.length === 0) return <div className="cm-chat" />;
  // Feedback timestamp shows only under the last assistant group
  // (screenshots 23_04_00 / 23_05_01 / 00_43_24); earlier groups keep
  // the vote/copy/fork icons with no time. Callers may override the
  // label ("1m ago"); the mock thread defaults to "Just now".
  const lastAssistant = lastAssistantIndex(messages);
  return (
    <div className="cm-chat">
      <div className="cm-chat-list">
        {messages.map((message, index) => {
          switch (message.kind) {
            case 'user':
              return <UserBubble key={message.id} text={message.text} />;
            case 'assistant':
              return (
                <AssistantTurn
                  key={message.id}
                  message={message}
                  timeLabel={index === lastAssistant ? (timeLabel ?? 'Just now') : undefined}
                  onOpenCanvas={onOpenCanvas}
                  onBranch={onBranch}
                />
              );
            case 'canvas-artifact':
              return (
                <CanvasCard
                  key={message.id}
                  title={message.title}
                  file={message.file}
                  onOpenCanvas={onOpenCanvas}
                />
              );
            case 'browser-artifact':
              return (
                <BrowserCard
                  key={message.id}
                  title={message.title}
                  url={message.url}
                  onOpenBrowser={onOpenBrowser}
                />
              );
            case 'tool':
              return <ToolRow key={message.id} message={message} />;
            case 'plan':
              return <PlanCard key={message.id} message={message} />;
            case 'files-changed':
              return (
                <FilesChangedCard
                  key={message.id}
                  files={message.files}
                  onReview={onReviewChanges}
                />
              );
            default:
              return null;
          }
        })}
      </div>
    </div>
  );
}
