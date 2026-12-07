// Grouped timeline (C-01/C-02/C-14/C-24/C-29/C-46/C-49): committed
// steps from session turns plus a SEPARATE live tail (streaming
// prose + live tool rows) that a settled step replaces atomically —
// committed entries never mutate. Reader-attributed scrolling via
// ConversationScroll (48px): only reader deviations unfollow, a
// jump-to-latest chip appears while streaming, prompt TOC anchors
// jump without any revert gesture. The compaction boundary renders
// in place (shadowed history stays visible). The approval card is
// anchored in its step; a recovered approval whose call is not in
// the visible steps falls back to the bottom, labelled recovered.
// Run-activity (S-26) is errors-owned and rendered by the shell
// slot; this folder consumes busy/live facts only.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SessionTurn } from '../session/record/schema.ts';
import {
  buildSteps, compactionInsertIndex, liveCallsOutsideSteps,
  promptTocAnchors, type LiveToolCall,
} from './steps.ts';
import {
  bottomScrollTop, initialScrollFollow, isProgrammaticScroll,
  reduceScrollFollow, showsJumpChip, type ScrollMetrics,
} from './ConversationScroll.ts';
import { StepGroup, CompactionRow } from './StepGroup.tsx';
import { ToolRow } from './ToolRow.tsx';
import { ProseStream } from './ProseStream.tsx';
import { DecisionCard, type DecisionRequest } from './DecisionCard.tsx';
import { ReasoningRow } from './ReasoningRow.tsx';
import type { ApprovalWaiterOutcome } from '../bridge/approval.ts';
import './conversation.css';

export interface CompactionView { through: number; text: string; kind?: string }

export interface TimelineProps {
  turns: readonly SessionTurn[];
  liveText?: string;
  /** Live reasoning delta when the session stream carries one (C-30). */
  liveReasoning?: string;
  reasoningVisible?: boolean;
  liveTools?: readonly LiveToolCall[];
  busy?: boolean;
  root?: string;
  pendingApproval?: DecisionRequest | null;
  recoveredApproval?: DecisionRequest | null;
  onDecideApproval?(callId: string, outcome: ApprovalWaiterOutcome, reason?: string): void | Promise<boolean | void> | boolean;
  onCancelApproval?(callId: string): void;
  onOpenFile?(path: string): void;
  onEditResend?(text: string): void;
  onFork?(): void;
  steeredTurnIds?: ReadonlySet<string>;
  compaction?: CompactionView | null;
  expandAll?: boolean;
  onExpandAllChange?(v: boolean): void;
  expandHint?: string;
  turnEnded?: boolean;
}

function metricsOf(el: HTMLElement): ScrollMetrics {
  return {
    scrollTop: el.scrollTop, scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  };
}

export function Timeline(props: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [follow, setFollow] = useState(() => initialScrollFollow(props.busy === true));
  const followRef = useRef(follow);
  followRef.current = follow;
  const [localExpandAll, setLocalExpandAll] = useState(false);
  const expandAll = props.expandAll ?? localExpandAll;
  const streaming = props.busy === true ||
    (props.liveText !== undefined && props.liveText !== '');

  useEffect(() => {
    setFollow((s) => reduceScrollFollow(s, {
      type: 'set-streaming', streaming,
    }).state);
  }, [streaming]);

  const steps = useMemo(() => buildSteps(props.turns, {
    ...(props.root !== undefined ? { root: props.root } : {}),
    busy: props.busy === true,
    live: props.liveTools ?? [],
    ...(props.steeredTurnIds !== undefined
      ? { steeredTurnIds: props.steeredTurnIds } : {}),
  }), [props.turns, props.root, props.busy, props.liveTools, props.steeredTurnIds]);

  // Pin while following; attribution recorded before the write.
  useEffect(() => {
    const el = scrollRef.current;
    if (el === null) return;
    const result = reduceScrollFollow(followRef.current, { type: 'content-appended' });
    if (result.pinToBottom) {
      const top = bottomScrollTop(metricsOf(el));
      followRef.current = { ...followRef.current, expectedProgrammaticTop: top };
      el.scrollTop = top;
    }
  }, [steps, props.liveText, props.liveTools, props.liveReasoning]);

  const onScroll = (): void => {
    const el = scrollRef.current;
    if (el === null) return;
    const m = metricsOf(el);
    const source = isProgrammaticScroll(m, followRef.current.expectedProgrammaticTop)
      ? 'programmatic-scroll' : 'reader-scroll';
    setFollow((s) => reduceScrollFollow(s, { type: source, metrics: m }).state);
  };

  const jumpToLatest = (): void => {
    const el = scrollRef.current;
    if (el === null) return;
    const top = bottomScrollTop(metricsOf(el));
    setFollow((s) => reduceScrollFollow(s, {
      type: 'jump-to-latest', targetTop: top,
    }).state);
    el.scrollTop = top;
  };

  const toc = useMemo(() => promptTocAnchors(steps), [steps]);
  const jumpToAnchor = (anchorId: string, turnIndex: number): void => {
    const root = scrollRef.current;
    const target = root?.ownerDocument.getElementById(anchorId);
    if (root === null || root === undefined || target === null || target === undefined) return;
    setFollow((s) => reduceScrollFollow(s, {
      type: 'reader-jump', targetTop: root.scrollTop,
    }).state);
    void turnIndex;
    target.scrollIntoView({ block: 'start' });
  };

  const liveOutside = useMemo(
    () => liveCallsOutsideSteps(steps, props.liveTools ?? []),
    [steps, props.liveTools]);
  const compactionAt = props.compaction != null
    ? compactionInsertIndex(steps, props.compaction.through) : null;

  const renderDecision = (request: DecisionRequest, recovered: boolean): ReactNode => (
    <DecisionCardMount request={request} recovered={recovered} props={props} />
  );

  const findDecisionStep = (request: DecisionRequest | null | undefined): number => {
    if (request == null) return -1;
    return steps.findIndex((s) => s.tools.some((t) => t.callId === request.callId));
  };
  const activeStep = findDecisionStep(props.pendingApproval);
  const recoveredStep = props.recoveredApproval != null
    ? findDecisionStep(props.recoveredApproval) : -1;
  const bottomDecision = (props.pendingApproval != null && activeStep < 0)
    ? props.pendingApproval : null;
  const bottomRecovered = (props.recoveredApproval != null && recoveredStep < 0)
    ? props.recoveredApproval : null;

  let lastAssistantIndex = -1;
  steps.forEach((s, i) => { if (s.kind === 'assistant') lastAssistantIndex = i; });
  const stepNode = (step: (typeof steps)[number], index: number): ReactNode => {
    const decisionRequest = props.pendingApproval != null && activeStep === index
      ? props.pendingApproval
      : props.recoveredApproval != null && recoveredStep === index
        ? props.recoveredApproval : null;
    return (
      <StepGroup key={step.key} step={step}
        turnEnded={props.turnEnded ?? !streaming}
        hasPendingDecision={props.pendingApproval != null}
        expandAll={expandAll}
        expandHint={props.expandHint ?? 'ctrl+o to view transcript'}
        onOpenFile={props.onOpenFile}
        onEditResend={props.onEditResend} onFork={props.onFork}
        idle={!props.busy}
        reasoningRunning={props.busy === true && index === lastAssistantIndex}
        reasoningVisible={props.reasoningVisible !== false}
        decisionForCallId={decisionRequest?.callId ?? null}
        decisionNode={decisionRequest !== null
          ? renderDecision(decisionRequest,
              decisionRequest === props.recoveredApproval) : undefined} />
    );
  };

  const renderedSteps: ReactNode[] = [];
  steps.forEach((step, i) => {
    if (compactionAt === i && props.compaction != null) {
      renderedSteps.push(
        <CompactionRow key="compaction" text={props.compaction.text}
          kind={props.compaction.kind} />);
    }
    renderedSteps.push(stepNode(step, i));
  });
  if (compactionAt === steps.length && props.compaction != null) {
    renderedSteps.push(
      <CompactionRow key="compaction" text={props.compaction.text}
        kind={props.compaction.kind} />);
  }

  return (
    <div className="cm-conv-timeline-wrap">
      <div className="cm-conv-timeline-bar">
        {toc.length > 0 ? (
          <details className="cm-conv-toc">
            <summary>Prompts</summary>
            <span>
              {toc.map((a) => (
                <button key={a.anchorId} type="button" className="cm-conv-mini"
                  onClick={() => jumpToAnchor(a.anchorId, a.turnIndex)}>
                  {a.label}
                </button>
              ))}
            </span>
          </details>
        ) : null}
        <button type="button" className="cm-conv-mini" aria-pressed={expandAll}
          onClick={() => {
            const next = !expandAll;
            setLocalExpandAll(next);
            props.onExpandAllChange?.(next);
          }}>
          {expandAll ? 'Collapse all' : 'Expand all'}
        </button>
        <span className="cm-conv-note">ctrl+o expands the transcript</span>
      </div>
      <div ref={scrollRef} className="cm-conv-timeline" onScroll={onScroll}
        aria-label="Conversation" data-testid="conversation-scroll">
        {steps.length === 0 && (props.liveText ?? '') === '' &&
        (props.liveReasoning ?? '') === '' && liveOutside.length === 0 ? (
          <p className="cm-conv-empty">No messages yet.</p>
        ) : renderedSteps}
        {props.liveReasoning !== undefined && props.liveReasoning !== '' ? (
          <ReasoningRow reasoning={props.liveReasoning} running
            visible={props.reasoningVisible !== false} expandAll={expandAll} />
        ) : null}
        {liveOutside.map((live) => {
          return (
            <div key={live.id} className="cm-conv-live-tool">
              <ToolRow model={liveModelOf(live, props.root)}
                forceExpanded={expandAll}
                expandHint={props.expandHint}
                onOpenFile={props.onOpenFile} />
            </div>
          );
        })}
        {(props.liveText ?? '') !== '' ? (
          <div className="cm-conv-live-tail" aria-label="Current response">
            <ProseStream text={props.liveText ?? ''} streaming />
          </div>
        ) : null}
        {bottomDecision !== null ? (
          <div className="cm-conv-decision-fallback">
            <p className="cm-conv-note">Approval (recovered — shown at the end)</p>
            <DecisionCardMount request={bottomDecision} recovered props={props} />
          </div>
        ) : null}
        {bottomRecovered !== null ? (
          <div className="cm-conv-decision-fallback">
            <p className="cm-conv-note">Recovered approval</p>
            <DecisionCardMount request={bottomRecovered} recovered props={props} />
          </div>
        ) : null}
      </div>
      {showsJumpChip(follow) ? (
        <button type="button" className="cm-conv-jump" onClick={jumpToLatest}>
          Jump to latest
        </button>
      ) : null}
    </div>
  );
}

function liveModelOf(live: LiveToolCall, root?: string) {
  // Reuse the committed-step builder's live enrichment via a
  // synthetic assistant turn so states/describers stay single-home.
  const steps = buildSteps([{
    role: 'assistant', content: '',
    calls: [{ id: live.id, name: live.name, arguments: live.arguments }],
  }], { root, live: [live] });
  return steps[0].tools[0];
}

function DecisionCardMount(props: {
  request: DecisionRequest; recovered: boolean; props: TimelineProps;
}) {
  const request = props.recovered
    ? { ...props.request, recovered: true } : props.request;
  return (
    <DecisionCard request={request}
      onDecide={(outcome, reason) =>
        props.props.onDecideApproval?.(props.request.callId, outcome, reason)}
      {...(props.props.onCancelApproval !== undefined
        ? { onCancel: () => props.props.onCancelApproval?.(props.request.callId) }
        : {})} />
  );
}
