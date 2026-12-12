import type { Ref } from 'react';
import type { ChatMessage } from '../app/data.ts';
import AssistantTurn from './AssistantTurn.tsx';
import BrowserCard from './BrowserCard.tsx';
import CanvasCard from './CanvasCard.tsx';
import FilesChangedCard from './FilesChangedCard.tsx';
import PlanCard from './PlanCard.tsx';
import ModeSwitchCard from './ModeSwitchCard.tsx';
import BuildCard from './BuildCard.tsx';
import ToolRow from './ToolRow.tsx';
import { turnReviewAt, withTurnChanges, type TurnReview } from './turnChanges.ts';
import UserBubble from './UserBubble.tsx';
import { groupToolRuns, isCompletedReply, lastAssistantIndex, lastToolIndex } from './messageListModel.ts';
import ToolRunGroup from './ToolRunGroup.tsx';
import { lastUserTextBefore, usageLimitBannerIndex } from './usageLimit.ts';
import { planBuildSource, type PlanBuildKind, type PlanBuildSource } from './planBuild.ts';
import './chat.css';
import './chatExtra.css';

export default function MessageList({
  messages,
  contentRef,
  timeLabel,
  sessionId,
  onReviewChanges, onOpenFile, onOpenDirectory,
  onOpenSession,
  onOpenCanvas,
  onOpenBrowser,
  onBranch,
  onBuildPlan,
  onReviewPlan,
  pinnedPlanId,
  planBuilding,
  isSending,
  pendingApprovalCallId,
  onResume,
}: {
  messages: ChatMessage[];
  contentRef?: Ref<HTMLDivElement>;
  timeLabel?: string;
  /** Session key for persisted assistant feedback votes. */
  sessionId?: string | null;
  /** Opens the Changes review pane from a files-changed card, when wired. */
  onReviewChanges?: (review: TurnReview) => void;
  onOpenFile?: (path: string, line?: number) => void;
  onOpenDirectory?: (path: string) => void;
  onOpenSession?: (id: string) => void;
  /** Opens the named canvas/file from an artifact card or `canvas:` link. */
  onOpenCanvas?: (file?: string) => void;
  /** Opens the Browser pane at an artifact card's url, when wired. */
  onOpenBrowser?: (url?: string) => void;
  /** Branches from an assistant message (host session fork), when wired. */
  onBranch?: () => void;
  /** Real host send for a PlanCard Build action. */
  onBuildPlan?: (kind: PlanBuildKind, plan: PlanBuildSource) => void | Promise<void>;
  onReviewPlan?: (plan: PlanBuildSource) => void;
  pinnedPlanId?: string;
  /** Host sending state for the active session. */
  planBuilding?: boolean;
  /** Session turn in flight: the latest tool row renders running. */
  isSending?: boolean;
  /** callId of the host pending approval: its tool row renders waiting-approval. */
  pendingApprovalCallId?: string | null;
  /** Resends the last user text from a usage-limit banner, when wired. */
  onResume?: (text: string) => void;
}) {
  // Empty state is owned by EmptyChat (CodeApp renders it instead of
  // the thread) — MessageList renders nothing until first message.
  if (messages.length === 0) return <div className="cm-chat" />;
  messages = withTurnChanges(messages);
  // Feedback timestamp shows only under the last assistant group
  // (screenshots 23_04_00 / 23_05_01 / 00_43_24); earlier groups keep
  // the vote/copy/fork icons with no time. Callers may override the
  // label ("1m ago"); the mock thread defaults to "Just now".
  const lastAssistant = lastAssistantIndex(messages);
  const lastTool = lastToolIndex(messages);
  const lastMessage = messages.at(-1);
  // Cursor's live phase line: while the model has produced no tool
  // row and no text yet this round, the transcript shows "Thinking".
  const waitingForActivity = Boolean(isSending) && (
    lastMessage?.kind === 'user'
    || (lastMessage?.kind === 'assistant' && lastMessage.text.trim() === '' && !lastMessage.thoughtBody)
  );
  // Between settled tool rows and the next model round Cursor shows
  // the quiet phase line instead of blank space.
  const planningNextMoves = Boolean(isSending) && lastMessage?.kind === 'tool'
    && lastMessage.stat?.trim().toLowerCase() !== 'running';
  const usageBannerAt = usageLimitBannerIndex(messages);
  const renderToolMessage = (message: (typeof messages)[number], index: number, showHeading = false) =>
    message.kind === 'tool' ? (
      <ToolRow
        key={message.id}
        message={message}
        heading={showHeading}
        expanded
        onOpenFile={onOpenFile}
        onOpenSession={onOpenSession}
        running={Boolean(isSending) && index === lastTool}
        pendingApproval={
          pendingApprovalCallId != null
          && pendingApprovalCallId !== ''
          && message.callId === pendingApprovalCallId
        }
      />
    ) : null;

  return (
    <div className="cm-chat">
      <div className="cm-chat-list" ref={contentRef}>
        {groupToolRuns(messages).map((item) => {
          if (item.kind === 'activity') {
            return (
              <ToolRunGroup
                key={item.id}
                item={item}
                running={Boolean(isSending) && item.indexes.includes(lastTool)}
                onOpenFile={onOpenFile}
                onOpenDirectory={onOpenDirectory}
              >
                {item.indexes.map((idx) => renderToolMessage(messages[idx], idx,
                  item.tools.length > 1 || (messages[idx].kind === 'tool' && !!messages[idx].diff?.length)))}
              </ToolRunGroup>
            );
          }
          const index = item.index;
          const message = messages[index];
          switch (message.kind) {
            case 'user':
              return <UserBubble key={message.id} text={message.text} mode={message.mode} />;
            case 'assistant':
              return (
                <AssistantTurn
                  key={`${sessionId ?? ''}:${message.id}`}
                  message={message}
                  sessionId={sessionId}
                  live={Boolean(isSending) && index === lastAssistant}
                  showFeedback={isCompletedReply(messages, index) && message.text.trim() !== ''
                    && !(index === lastAssistant && Boolean(isSending))}
                  timeLabel={index === lastAssistant ? (timeLabel ?? 'Just now') : undefined}
                  onOpenCanvas={onOpenCanvas}
                  onBranch={onBranch}
                  showUsageBanner={index === usageBannerAt}
                  resumeText={index === usageBannerAt ? lastUserTextBefore(messages, index) : null}
                  onResume={onResume}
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
                  selector={message.selector}
                  onOpenBrowser={onOpenBrowser}
                />
              );
            case 'tool':
              return renderToolMessage(message, index);
            case 'plan':
              if (message.id === pinnedPlanId) return null;
              return (
                <PlanCard
                  key={message.id}
                  message={message}
                  onReview={onReviewPlan && planBuildSource(message).documentId
                    ? () => onReviewPlan(planBuildSource(message)) : undefined}
                  onBuild={onBuildPlan ? (kind) => onBuildPlan(kind, planBuildSource(message)) : undefined}
                  building={planBuilding}
                />
              );
            case 'mode-switch':
              return <ModeSwitchCard key={message.id} message={message} sessionId={sessionId} />;
            case 'build':
              return <BuildCard key={message.id} message={message} />;
            case 'files-changed':
              return (
                <FilesChangedCard
                  key={message.id}
                  files={message.files}
                  onReview={onReviewChanges ? () => onReviewChanges(turnReviewAt(messages, index, message)) : undefined}
                  onOpenFile={onOpenFile}
                />
              );
            default:
              return null;
          }
        })}
        {waitingForActivity ? (
          <div className="cm-live-progress" role="status">
            Thinking<span className="cm-live-dots" aria-hidden="true" />
          </div>
        ) : planningNextMoves ? (
          <div className="cm-live-progress" role="status">Planning next moves</div>
        ) : null}
      </div>
    </div>
  );
}
