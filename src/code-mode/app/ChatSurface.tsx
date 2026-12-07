import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, X } from 'lucide-react';
import type { ChatMessage } from './data.ts';
import MessageList from '../chat/MessageList.tsx';
import EmptyChat from '../chat/EmptyChat.tsx';
import OnRepoRail from '../panes/OnRepoRail.tsx';
import type { PaneKind } from '../panes/paneModel.ts';

export interface ChatSurfaceProps {
  /** External chat override slot (CodeApp `chat` prop). */
  chatOverride?: ReactNode;
  messages: ChatMessage[];
  activeTitle: string;
  /** Composer for the empty state (seeded by the host). */
  composerEmpty: ReactNode;
  /** Composer for the threaded state. */
  composerThread: ReactNode;
  onPlanNewIdea(): void;
  onSuggestion(prompt: string): void;
  onReviewChanges(): void;
  /** Opens the Canvas pane (canvas cards/links, /canvas sends). */
  onOpenCanvas?: () => void;
  /** Split grid rendered instead of the single thread when active. */
  splitView: ReactNode | null;
  showRail: boolean;
  folderName: string;
  onOpenPane(kind: PaneKind): void;
}

/**
 * Centre chat column: split grid when active, otherwise the empty
 * state (selectors + starters) or the scrolling thread with its
 * composer, new-messages pill, and the "On <repo>" rail while no
 * right pane is open.
 */
export default function ChatSurface({
  chatOverride, messages, activeTitle,
  composerEmpty, composerThread,
  onPlanNewIdea, onSuggestion, onReviewChanges, onOpenCanvas,
  splitView, showRail, folderName, onOpenPane,
}: ChatSurfaceProps) {
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const [newMsgCount, setNewMsgCount] = useState(0);

  useEffect(() => {
    const prev = prevMsgCountRef.current;
    if (messages.length > prev && !atBottomRef.current) {
      setNewMsgCount((c) => c + (messages.length - prev));
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length]);

  return (
    <section className="cm-center" aria-label={activeTitle}>
      {splitView ?? (chatOverride ?? (messages.length === 0 ? (
        <EmptyChat
          onPlanNewIdea={onPlanNewIdea}
          onSuggestion={onSuggestion}
        >
          {composerEmpty}
        </EmptyChat>
      ) : (
        <>
          <div
            className="cm-thread-scroll"
            ref={threadScrollRef}
            onScroll={(event) => {
              const el = event.currentTarget;
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              atBottomRef.current = atBottom;
              if (atBottom) setNewMsgCount(0);
            }}
          >
            <MessageList
              messages={messages}
              onReviewChanges={onReviewChanges}
              onOpenCanvas={onOpenCanvas}
            />
          </div>
          {newMsgCount > 0 ? (
            <div className="cm-newmsg-row">
              <span className="cm-newmsg-pill">
                <button
                  type="button"
                  className="cm-newmsg-main"
                  onClick={() => {
                    threadScrollRef.current?.scrollTo({
                      top: threadScrollRef.current.scrollHeight,
                      behavior: 'smooth',
                    });
                    setNewMsgCount(0);
                  }}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                  {newMsgCount} New Message{newMsgCount === 1 ? '' : 's'}
                </button>
                <button
                  type="button"
                  className="cm-newmsg-dismiss"
                  aria-label="Dismiss new messages"
                  onClick={() => setNewMsgCount(0)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            </div>
          ) : null}
          <div className="cm-composer-zone">{composerThread}</div>
        </>
      )))}
      {showRail && !splitView ? (
        <OnRepoRail folderName={folderName} onOpen={onOpenPane} />
      ) : null}
    </section>
  );
}
