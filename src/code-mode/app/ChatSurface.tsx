import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, Globe, ShieldAlert, X } from 'lucide-react';
import type { ChatMessage } from './data.ts';
import { planBuildSource, type PlanBuildKind, type PlanBuildSource } from '../chat/planBuild.ts';
import type {
  AgentPendingApproval,
  PendingApprovalDecision,
} from './tauriApproval.ts';
import './approval.css';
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
  /** Opens the named file/canvas from a card or `canvas:` link, when wired. */
  onOpenCanvas?: (file?: string) => void;
  /** Opens the Browser pane at an artifact card's url, when wired. */
  onOpenBrowser?: (url?: string) => void;
  /** Branches from an assistant message (host session fork). */
  onBranch?: () => void;
  /** Real host send for a PlanCard Build action. */
  onBuildPlan?: (kind: PlanBuildKind, plan: PlanBuildSource) => void;
  /** Host sending state for the active session (drives Build busy state). */
  planBuilding?: boolean;
  /** Split grid rendered instead of the single thread when active. */
  splitView: ReactNode | null;
  showRail: boolean;
  folderName: string;
  onOpenPane(kind: PaneKind, target?: string): void;
  /** Active session id (approval keying, feedback votes, plan/build send). */
  activeSessionId?: string | null;
  /** Pending needs-approval call for the active session, when one waits. */
  pendingApproval?: AgentPendingApproval | null;
  /** Wire a decision (`once` executes; `decline` clears the host approval); may return a promise. */
  onDecideApproval?(decision: PendingApprovalDecision): void | Promise<void>;
  /** Resends the last user text from a usage-limit banner (host send), when wired. */
  onResume?: (text: string) => void;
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
  onBuildPlan, planBuilding,
  splitView, showRail, folderName, onOpenPane,
  activeSessionId, pendingApproval, onDecideApproval, onResume,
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
  // Real context chip only: the latest browser artifact's own url (never a
  // generic/unconditional chip); absent artifact = no chip at all.
  const lastBrowser = [...messages].reverse().find((m) => m.kind === 'browser-artifact');
  const lastBrowserUrl = lastBrowser?.kind === 'browser-artifact' ? lastBrowser.url : undefined;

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
              sessionId={activeSessionId}
              onReviewChanges={onReviewChanges}
              onOpenFile={(path) => onOpenPane('editor', path)}
              onOpenCanvas={onOpenCanvas}
              onOpenBrowser={onOpenBrowser}
              onBranch={onBranch}
              onBuildPlan={onBuildPlan}
              planBuilding={planBuilding}
              isSending={planBuilding}
              pendingApprovalCallId={pendingApproval?.callId ?? null}
              onResume={onResume}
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
            {pendingApproval ? (
              <ApprovalCard
                key={`${activeSessionId ?? ''}:${pendingApproval.callId}`}
                approval={pendingApproval}
                onDecide={(decision) => onDecideApproval?.(decision)}
              />
            ) : null}
            {lastPlan && lastPlan.kind === 'plan' ? (
              <div className="cm-plan-foot">
                <PlanCard
                  message={lastPlan}
                  defaultOpen
                  onBuild={onBuildPlan ? (kind) => onBuildPlan(kind, planBuildSource(lastPlan)) : undefined}
                  building={planBuilding}
                />
              </div>
            ) : null}
            {lastBrowserUrl !== undefined ? (
              <div className="cm-ctx-chips">
                <button
                  type="button"
                  className="cm-ctx-chip"
                  onClick={() => onOpenPane('browser', lastBrowserUrl)}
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

/**
 * Needs-approval card for the active session's pending tool call:
 * the host prompt + detail (exact command for shell calls), with
 * Approve once (host `agent_execute_approved_shell`, decision
 * `once`) and Reject (host `agent_clear_pending_approval`).
 * Renders
 * nothing when no approval is pending.
 */
function ApprovalCard({
  approval,
  onDecide,
}: {
  approval: AgentPendingApproval;
  onDecide(decision: PendingApprovalDecision): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const decide = (decision: PendingApprovalDecision): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result: unknown = onDecide(decision);
      if (result instanceof Promise) {
        void result.then(
          () => setBusy(false),
          (err: unknown) => {
            setBusy(false);
            setError(err instanceof Error ? err.message : String(err));
          },
        );
      } else {
        setBusy(false);
      }
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="cm-approval-card" role="alert">
      <div className="cm-approval-head">
        <ShieldAlert size={14} aria-hidden="true" />
        <span className="cm-approval-prompt">{approval.prompt}</span>
        <span className="cm-approval-tool">{approval.tool}</span>
      </div>
      <div className="cm-approval-detail">{approval.detail}</div>
      {error !== null ? (
        <div className="cm-approval-error">Could not apply decision: {error}</div>
      ) : null}
      <div className="cm-approval-actions">
        <button
          type="button"
          className="cm-approval-approve"
          disabled={busy}
          onClick={() => decide('once')}
        >
          Approve once
        </button>
        <button
          type="button"
          className="cm-approval-reject"
          disabled={busy}
          onClick={() => decide('decline')}
        >
          Reject
        </button>
      </div>
    </div>
  );
}
