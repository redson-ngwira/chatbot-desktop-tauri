import type { ChatMessage } from '../app/data.ts';
import AssistantTurn from './AssistantTurn.tsx';
import FilesChangedCard from './FilesChangedCard.tsx';
import PlanCard from './PlanCard.tsx';
import ToolRow from './ToolRow.tsx';
import UserBubble from './UserBubble.tsx';
import './chat.css';

export default function MessageList({
  messages,
  timeLabel,
  onReviewChanges,
}: {
  messages: ChatMessage[];
  timeLabel?: string;
  /** Opens the Changes review pane from a files-changed card, when wired. */
  onReviewChanges?: () => void;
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
              return <AssistantTurn key={message.id} message={message} timeLabel={timeLabel} />;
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
