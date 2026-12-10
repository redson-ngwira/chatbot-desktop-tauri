import { useRef, useState, type ReactNode } from 'react';
import { ArrowDown, Globe, ShieldAlert, X } from 'lucide-react';
import type { ChatMessage, ContextCompactionNotice } from './data.ts';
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
import { useThreadFollow } from '../chat/useThreadFollow.ts';
import type { TurnReview } from '../chat/turnChanges.ts';
import AgentContextNotice from '../chat/AgentContextNotice.tsx';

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
  onReviewChanges(review: TurnReview): void;
  /** Opens the named file/canvas from a card or `canvas:` link, when wired. */
  onOpenCanvas?: (file?: string) => void;
  /** Opens the Browser pane at an artifact card's url, when wired. */
  onOpenBrowser?: (url?: string) => void;
  /** Branches from an assistant message (host session fork). */
  onBranch?: () => void;
  /** Real host send for a PlanCard Build action. */
  onBuildPlan?: (kind: PlanBuildKind, plan: PlanBuildSource) => void | Promise<void>;
  /** Host sending state for the active session (drives Build busy state). */
  planBuilding?: boolean;
  /** Split grid rendered instead of the single thread when active. */
  splitView: ReactNode | null;
  showRail: boolean;
  folderName: string;
  onOpenPane(kind: PaneKind, target?: string, line?: number): void;
  onOpenSession?: (id: string) => void;
  /** Active session id (approval keying, feedback votes, plan/build send). */
  activeSessionId?: string | null;
  /** Pending needs-approval call for the active session, when one waits. */
  pendingApproval?: AgentPendingApproval | null;
  contextCompaction?: ContextCompactionNotice;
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
  splitView, showRail, folderName, onOpenPane, onOpenSession,
  activeSessionId, pendingApproval, onDecideApproval, onResume,
  contextCompaction,
}: ChatSurfaceProps) {
  const follow = useThreadFollow(activeSessionId, splitView || chatOverride ? 0 : messages.length);
  // Sticky "Review Plan" foot card (screenshot 23_07_49): the latest
  // plan message stays pinned above the composer while scrolling.
  // Sticky Review Plan foot shows only when the plan is the final
  // message (screenshots 23_07_49+); mid-thread plans render inline only.
  const lastMessage = messages[messages.length - 1];
  const lastPlan = lastMessage?.kind === 'plan' ? lastMessage : null;
  const openPlan = (plan: PlanBuildSource) => onOpenPane('plan', plan.documentId);
  // Real context chip only: the latest browser artifact's own url (never a
  // generic/unconditional chip); absent artifact = no chip at all.
  const lastBrowser = [...messages].reverse().find((m) => m.kind === 'browser-artifact');
  const lastBrowserUrl = lastBrowser?.kind === 'browser-artifact' ? lastBrowser.url : undefined;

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
            ref={follow.scrollRef}
            onScroll={follow.onScroll}
          >
            <MessageList
              messages={messages}
              contentRef={follow.contentRef}
              sessionId={activeSessionId}
              onReviewChanges={onReviewChanges}
              onOpenFile={(path, line) => onOpenPane('editor', path, line)}
              onOpenDirectory={(path) => onOpenPane('files', path)}
              onOpenSession={onOpenSession}
              onOpenCanvas={onOpenCanvas}
              onOpenBrowser={onOpenBrowser}
              onBranch={onBranch}
              onBuildPlan={onBuildPlan}
              onReviewPlan={openPlan}
              pinnedPlanId={lastPlan?.id}
              planBuilding={planBuilding}
              isSending={planBuilding}
              pendingApprovalCallId={pendingApproval?.callId ?? null}
              onResume={onResume}
            />
          </div>
          {follow.newMsgCount > 0 ? (
            <div className="cm-newmsg-row">
              <span className="cm-newmsg-pill">
                <button
                  type="button"
                  className="cm-newmsg-main"
                  onClick={follow.scrollToBottom}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                  {follow.newMsgCount} New Message{follow.newMsgCount === 1 ? '' : 's'}
                </button>
                <button
                  type="button"
                  className="cm-newmsg-dismiss"
                  aria-label="Dismiss new messages"
                  onClick={follow.dismissCount}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            </div>
          ) : null}
          {!follow.atBottom && follow.newMsgCount === 0 ? (
            <div className="cm-scrolldown-row">
              <button
                type="button"
                className="cm-scrolldown-btn"
                aria-label="Scroll to bottom"
                onClick={follow.scrollToBottom}
              >
                <ArrowDown size={14} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <div className="cm-composer-zone">
            {contextCompaction ? <AgentContextNotice notice={contextCompaction} /> : null}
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
                  key={lastPlan.id}
                  message={lastPlan}
                  defaultOpen
                  onReview={planBuildSource(lastPlan).documentId ? () => openPlan(planBuildSource(lastPlan)) : undefined}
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

/** Resolve the exact command and wait for the host turn result. */
function ApprovalCard({
  approval,
  onDecide,
}: {
  approval: AgentPendingApproval;
  onDecide(decision: PendingApprovalDecision): void | Promise<void>;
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
