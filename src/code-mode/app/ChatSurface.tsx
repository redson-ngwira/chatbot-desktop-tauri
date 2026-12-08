import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, Globe, Terminal, X } from 'lucide-react';
import type { ChatMessage } from './data.ts';
import MessageList from '../chat/MessageList.tsx';
import EmptyChat from '../chat/EmptyChat.tsx';
import PlanCard from '../chat/PlanCard.tsx';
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
  /** Opens the Browser pane (browser-artifact cards). */
  onOpenBrowser?: () => void;
  /** Branches from an assistant message (host session fork). */
  onBranch?: () => void;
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
  onPlanNewIdea, onSuggestion, onReviewChanges, onOpenCanvas, onOpenBrowser, onBranch,
  splitView, showRail, folderName, onOpenPane,
}: ChatSurfaceProps) {
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const prevMsgCountRef = useRef(0);
  const [newMsgCount, setNewMsgCount] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  // Sticky "Review Plan" foot card (screenshot 23_07_49): the latest
  // plan message stays pinned above the composer while scrolling.
  // Sticky Review Plan foot shows only when the plan is the final
  // message (screenshots 23_07_49+); mid-thread plans render inline only.
  const lastMessage = messages[messages.length - 1];
  const lastPlan = lastMessage?.kind === 'plan' ? lastMessage : null;

  const scrollToBottom = () => {
    threadScrollRef.current?.scrollTo({
      top: threadScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
    setNewMsgCount(0);
    setAtBottom(true);
  };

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
              const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              atBottomRef.current = bottom;
              setAtBottom(bottom);
              if (bottom) setNewMsgCount(0);
            }}
          >
            <MessageList
              messages={messages}
              onReviewChanges={onReviewChanges}
              onOpenCanvas={onOpenCanvas}
              onOpenBrowser={onOpenBrowser}
              onBranch={onBranch}
            />
          </div>
          {newMsgCount > 0 ? (
            <div className="cm-newmsg-row">
              <span className="cm-newmsg-pill">
                <button
                  type="button"
                  className="cm-newmsg-main"
                  onClick={scrollToBottom}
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
          {!atBottom && newMsgCount === 0 ? (
            <div className="cm-scrolldown-row">
              <button
                type="button"
                className="cm-scrolldown-btn"
                aria-label="Scroll to bottom"
                onClick={scrollToBottom}
              >
                <ArrowDown size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <div className="cm-composer-zone">
            {lastPlan && lastPlan.kind === 'plan' ? (
              <div className="cm-plan-foot">
                <PlanCard message={lastPlan} defaultOpen />
              </div>
            ) : null}
            {messages.some((m) => m.kind === 'browser-artifact') ? (
              <div className="cm-ctx-chips">
                <button
                  type="button"
                  className="cm-ctx-chip"
                  title="Open terminals (1)"
                  onClick={() => onOpenPane('terminal')}
                >
                  <Terminal size={12} aria-hidden="true" />
                  1 Terminal
                </button>
                <button
                  type="button"
                  className="cm-ctx-chip"
                  onClick={() => onOpenPane('browser')}
                >
                  <Globe size={12} aria-hidden="true" />
                  Browser
                  <span className="cm-ctx-dot" aria-hidden="true" />
                </button>
              </div>
            ) : null}
            {composerThread}
          </div>
        </>
      )))}
      {showRail && !splitView ? (
        <OnRepoRail folderName={folderName} onOpen={onOpenPane} />
      ) : null}
    </section>
  );
}
