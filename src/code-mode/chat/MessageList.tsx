import type { ChatMessage } from '../app/data.ts';
import AssistantTurn from './AssistantTurn.tsx';
import CanvasCard from './CanvasCard.tsx';
import FilesChangedCard from './FilesChangedCard.tsx';
import PlanCard from './PlanCard.tsx';
import ToolRow from './ToolRow.tsx';
import UserBubble from './UserBubble.tsx';
import './chat.css';

export default function MessageList({
  messages,
  timeLabel,
  onReviewChanges,
  onOpenCanvas,
}: {
  messages: ChatMessage[];
  timeLabel?: string;
  /** Opens the Changes review pane from a files-changed card, when wired. */
  onReviewChanges?: () => void;
  /** Opens the Canvas pane from an artifact card or canvas: link, when wired. */
  onOpenCanvas?: () => void;
}) {
  // Empty state is owned by EmptyChat (CodeApp renders it instead of
  // the thread) — MessageList renders nothing until first message.
  if (messages.length === 0) return <div className="cm-chat" />;
  return (
    <div className="cm-chat">
      <div className="cm-chat-list">
        {messages.map((message) => {
          switch (message.kind) {
            case 'user':
              return <UserBubble key={message.id} text={message.text} />;
            case 'assistant':
              return (
                <AssistantTurn
                  key={message.id}
                  message={message}
                  timeLabel={timeLabel}
                  onOpenCanvas={onOpenCanvas}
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
