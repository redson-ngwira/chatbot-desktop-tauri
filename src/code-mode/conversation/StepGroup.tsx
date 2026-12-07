// One turn's steps (C-01/C-06/C-14/C-29/C-34/C-46): user prose
// (plain), assistant prose, grouped tool rows (an "Exploring"
// parent for consecutive read/list/search, a failing call breaks
// the group and stays visible), the approval DecisionCard anchored
// inside the step whose call it answers (Timeline passes the node
// in; the tool row keeps its shield state as the record), admitted-
// steer chips, and artifact slots passed in by later folders.

import { useEffect, useState, type ReactNode } from 'react';
import { groupTools, type StepModel } from './steps.ts';
import { ProseStream } from './ProseStream.tsx';
import { ToolRow } from './ToolRow.tsx';
import { MessageActions } from './MessageActions.tsx';
import { ReasoningRow } from './ReasoningRow.tsx';

export interface StepGroupProps {
  step: StepModel;
  /** True once the run turn ended: process rows fold (C-46). */
  turnEnded?: boolean;
  hasPendingDecision?: boolean;
  expandAll?: boolean;
  expandHint?: string;
  onOpenFile?(path: string): void;
  /** DecisionCard node for a call in this step (C-14 anchor). */
  decisionForCallId?: string | null;
  decisionNode?: ReactNode;
  artifacts?: ReactNode;
  onEditResend?(text: string): void;
  onFork?(): void;
  idle?: boolean;
  /** Latest assistant step of a live turn: Think row runs (C-30). */
  reasoningRunning?: boolean;
  /** Display visibility toggle, independent of effort (C-30/C-50). */
  reasoningVisible?: boolean;
}

function ExploringGroup(props: {
  tools: StepModel['tools']; folded: boolean;
  expandAll?: boolean; expandHint?: string; onOpenFile?(path: string): void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (props.folded) setOpen(false); }, [props.folded]);
  const expanded = props.expandAll ?? open;
  return (
    <div className="cm-conv-exploring">
      <button type="button" className="cm-conv-exploring-head"
        aria-expanded={expanded}
        onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true">▸</span>
        Exploring · {props.tools.length} reads/searches
        <span className="cm-conv-sr-only">{expanded ? 'expanded' : 'collapsed'}</span>
      </button>
      {expanded ? (
        <div className="cm-conv-exploring-body">
          {props.tools.map((tool) => (
            <ToolRow key={tool.key} model={tool}
              forceExpanded={props.expandAll}
              expandHint={props.expandHint}
              onOpenFile={props.onOpenFile} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Compaction boundary row, in place at its log position (C-46). */
export function CompactionRow(props: {
  text: string; kind?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="cm-conv-compaction" data-compaction={props.kind ?? 'checkpoint'}>
      <button type="button" className="cm-conv-exploring-head"
        aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        Context compacted{props.kind !== undefined ? ` (${props.kind})` : ''}
      </button>
      {open ? (
        <pre className="cm-conv-body-pre cm-conv-compaction-text">{props.text}</pre>
      ) : null}
      <p className="cm-conv-note">
        Earlier history stays visible above — compaction never hides it.
      </p>
    </div>
  );
}

export function StepGroup(props: StepGroupProps) {
  const { step } = props;
  const folded = props.turnEnded === true && props.hasPendingDecision !== true;
  const groups = groupTools(step.tools);
  const decisionPlaced = { current: false };
  const renderSingle = (tool: StepModel['tools'][number]): ReactNode => {
    const node = (
      <ToolRow key={tool.key} model={tool}
        forceExpanded={props.expandAll}
        expandHint={props.expandHint}
        onOpenFile={props.onOpenFile} />
    );
    if (props.decisionNode !== undefined && props.decisionForCallId === tool.callId) {
      decisionPlaced.current = true;
      return (
        <span key={tool.key} className="cm-conv-anchored-decision">
          {node}
          {props.decisionNode}
        </span>
      );
    }
    return node;
  };
  return (
    <section className={`cm-conv-step cm-conv-step--${step.kind}`}
      id={`cm-conv-turn-${step.turnIndex}`}
      data-turn-index={step.turnIndex} aria-label={
        step.kind === 'user' ? 'Your message' :
        step.kind === 'orphan' ? 'Unmatched tool result' : 'Assistant'}>
      {step.kind === 'user' ? (
        <>
          {step.steered ? <span className="cm-conv-steer-chip">Steering</span> : null}
          <div className="cm-conv-user-text">{step.text}</div>
          <MessageActions text={step.text} role="user"
            turnInitial idle={props.idle}
            steeredOrMidTurn={step.steered}
            onEditResend={props.onEditResend} onFork={props.onFork} />
        </>
      ) : step.kind === 'orphan' ? (
        <>
          <p className="cm-conv-orphan-label">{step.text}</p>
          {step.tools.map(renderSingle)}
        </>
      ) : (
        <>
          {step.steered ? <span className="cm-conv-steer-chip">Steering</span> : null}
          {step.reasoning !== undefined ? (
            <ReasoningRow reasoning={step.reasoning}
              running={props.reasoningRunning === true}
              visible={props.reasoningVisible !== false}
              expandAll={props.expandAll} />
          ) : null}
          {step.text.trim() !== '' ? (
            <ProseStream text={step.text} interrupted={step.interrupted} />
          ) : null}
          {groups.map((group) => group.kind === 'exploring' ? (
            <ExploringGroup key={group.key} tools={group.tools}
              folded={folded} expandAll={props.expandAll}
              expandHint={props.expandHint} onOpenFile={props.onOpenFile} />
          ) : renderSingle(group.tool))}
          {props.decisionNode !== undefined && decisionPlaced.current === false &&
            props.decisionForCallId !== null && props.decisionForCallId !== undefined ? (
            <span className="cm-conv-anchored-decision-tail">{props.decisionNode}</span>
          ) : null}
          {props.artifacts}
        </>
      )}
    </section>
  );
}
