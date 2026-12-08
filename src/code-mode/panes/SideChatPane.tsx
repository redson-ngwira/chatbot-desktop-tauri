import { useRef, useState } from 'react';
import { MessageCircle, Monitor } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import AssistantTurn from '../chat/AssistantTurn.tsx';
import UserBubble from '../chat/UserBubble.tsx';
import Composer from '../composer/Composer.tsx';
import type { ContextChip } from '../composer/composerLogic.ts';
import './panes.css';

export interface SideChatPaneProps {
  /** Reference chips attached from editor selections (parent-owned). */
  chips: ContextChip[];
  onRemoveChip: (id: string) => void;
  /** Called after a message sends, so the parent can consume the chips. */
  onConsumeChips: () => void;
  /** Parent conversation label shown in the footer ("Side Chat · General chat"). */
  parentLabel?: string;
  /** First user message renames the tab (screenshot 01_17_52). */
  onFirstMessage?: (text: string) => void;
}

/**
 * Side chat (Cursor screenshots 23_54_33+): a secondary conversation in
 * the right pane with its own composer. Editor selections arrive as
 * reference chips; sending is local preview state until the bridge
 * source wires real side conversations in a later wave.
 */
export function SideChatPane({
  chips, onRemoveChip, onConsumeChips, parentLabel = 'General chat', onFirstMessage,
}: SideChatPaneProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const counter = useRef(0);

  const handleSend = (text: string) => {
    if (messages.length === 0) onFirstMessage?.(text.trim());
    counter.current += 1;
    const n = counter.current;
    setMessages((prev) => [
      ...prev,
      { kind: 'user', id: `side-user-${n}`, text },
      {
        kind: 'assistant',
        id: `side-assistant-${n}`,
        text: 'Got it — I will work on that in this side chat preview.',
        thoughtLabel: 'Thought briefly',
      },
    ]);
    onConsumeChips();
  };

  return (
    <div className="rp rp-sidechat" aria-label="Side chat">
      <div className="rp-sidechat-scroll">
        <div className="cm-chat">
          <div className="cm-chat-list">
            {messages.map((message, idx) => {
              if (message.kind === 'user') {
                return <UserBubble key={message.id} text={message.text} />;
              }
              if (message.kind === 'assistant') {
                const isLastAssistant =
                  !messages.slice(idx + 1).some((m) => m.kind === 'assistant');
                return (
                  <AssistantTurn
                    key={message.id}
                    message={message}
                    variant="sidechat"
                    timeLabel={isLastAssistant ? 'Just now' : undefined}
                  />
                );
              }
              return null;
            })}
          </div>
        </div>
      </div>
      <div className="rp-sidechat-composer">
        <Composer
          chips={chips}
          onRemoveChip={onRemoveChip}
          onSend={(text) => handleSend(text)}
        />
      </div>
      <div className="rp-sidechat-foot">
        <MessageCircle size={12} aria-hidden />
        <span>Side Chat · {parentLabel}</span>
        <span className="rp-sidechat-foot-sep" aria-hidden />
        <Monitor size={12} aria-hidden />
        <span>This Computer</span>
      </div>
    </div>
  );
}
