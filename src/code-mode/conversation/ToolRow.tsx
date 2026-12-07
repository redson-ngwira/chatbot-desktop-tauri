// Collapsed/expanded tool-call row (C-03…C-08, C-49): state glyph +
// text (never colour-only), verb+object summary (failure line
// replaces it), chevron only when content exists, single-path
// summary opens the file (stopPropagation, keyboard-operable),
// head+tail truncation with omission count when expanded, named
// expand-all hint from the shared binding (15b renders/binds the
// chord; conversation renders its text here). Presentation only:
// the model comes from steps.ts, raw payloads stay intact (C-51).

import { memo, useId, useState, type ReactNode } from 'react';
import {
  headTailLines, omissionLine, type ToolRowModel, type ToolRowState,
} from './steps.ts';

const GLYPHS: Record<ToolRowState, string> = {
  pending: '○', running: '◐', success: '✓', error: '✕', denied: '⊘',
  cancelled: '—', unknown: '?', interrupted: '⏸', skipped: '↷',
  informational: '◎',
};

export interface ToolRowProps {
  model: ToolRowModel;
  /** Global expand-all (C-49) overrides local state when defined. */
  forceExpanded?: boolean;
  defaultExpanded?: boolean;
  onOpenFile?(path: string): void;
  /** Ellipsis-line hint, e.g. "ctrl+o to view transcript". */
  expandHint?: string;
}

function ExpandedBody(props: { model: ToolRowModel; expandHint?: string }) {
  const { model } = props;
  const [showAll, setShowAll] = useState(false);
  const [copyNote, setCopyNote] = useState('');
  const copyBody = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(model.body);
      setCopyNote('Copied.');
    } catch { setCopyNote('Select code to copy'); }
  };
  const view = headTailLines(model.body);
  const truncated = view.omittedLines > 0 && !showAll;
  const lines = truncated
    ? [...view.head, omissionLine(view.omittedLines, props.expandHint), ...view.tail]
    : (model.body === '' ? [] : model.body.split('\n'));
  const pre = (text: string, label?: string, cls?: string): ReactNode => (
    <span className="cm-conv-body-block">
      {label !== undefined ? <span className="cm-conv-body-label">{label}</span> : null}
      <pre className={`cm-conv-body-pre ${cls ?? ''}`}>{text}</pre>
    </span>
  );
  return (
    <div className="cm-conv-tool-body">
      <div className="cm-conv-tool-body-bar">
        <button type="button" className="cm-conv-mini" onClick={() => void copyBody()}>
          Copy body
        </button>
        {copyNote !== '' ? <span role="status" className="cm-conv-note">{copyNote}</span> : null}
        {model.exitCode !== null && model.exitCode !== undefined ? (
          <span className="cm-conv-note">exit {model.exitCode}</span>
        ) : null}
      </div>
      {model.bodyKind === 'terminal' ? (
        <>
          {model.stdout !== undefined ? pre(model.stdout, 'stdout') : null}
          {model.stderr !== undefined
            ? pre(model.stderr, 'stderr', 'cm-conv-stderr') : null}
          {model.stdout === undefined && model.stderr === undefined
            ? pre(model.body) : null}
        </>
      ) : model.bodyKind === 'read' ? (
        <pre className="cm-conv-body-pre cm-conv-read-body">
          {lines.map((line, i) => (
            <span key={i} className="cm-conv-read-line">
              <span className="cm-conv-line-no">{truncated && i >= view.head.length && i < view.head.length + 1 ? '' : i + 1}</span>
              {line}
            </span>
          ))}
        </pre>
      ) : model.bodyKind === 'edit' ? (
        <>
          {model.intended !== undefined ? pre(model.intended, 'Intended') : null}
          {model.applied !== undefined ? pre(model.applied, 'Applied') : null}
          {model.intended === undefined && model.applied === undefined ? pre(model.body) : null}
        </>
      ) : (
        pre(model.body)
      )}
      {model.argsSummary !== '' && model.summary !== model.argsSummary ? (
        pre(model.argsSummary, 'Arguments')
      ) : null}
      {model.unknownTool || model.unknownStatus !== undefined ? (
        <details className="cm-conv-raw">
          <summary>Raw payload (preserved)</summary>
          <pre className="cm-conv-body-pre">{model.rawPayload}</pre>
        </details>
      ) : null}
      {truncated ? (
        <button type="button" className="cm-conv-mini"
          onClick={() => setShowAll(true)}>
          Show all {view.totalLines} lines
        </button>
      ) : null}
    </div>
  );
}

export const ToolRow = memo(function ToolRow(props: ToolRowProps) {
  const { model } = props;
  const [localExpanded, setLocalExpanded] = useState(props.defaultExpanded === true);
  const expanded = props.forceExpanded ?? localExpanded;
  const bodyId = useId();
  const dimDuration = model.state === 'error' || model.state === 'interrupted';
  const pathButton = model.singlePath && model.path !== undefined && props.onOpenFile !== undefined;
  const summaryNode = pathButton ? (
    <button type="button" className="cm-conv-tool-path"
      onClick={(e) => { e.stopPropagation(); props.onOpenFile?.(model.path as string); }}>
      {model.summary}
    </button>
  ) : <span className="cm-conv-tool-summary">{model.summary}</span>;
  return (
    <div className={`cm-conv-tool cm-conv-tool--${model.state}`}
      data-tool-state={model.state} data-orphan={model.orphan || undefined}>
      <button type="button" className="cm-conv-tool-head"
        aria-expanded={model.hasContent ? expanded : undefined}
        aria-controls={model.hasContent ? bodyId : undefined}
        disabled={!model.hasContent}
        onClick={() => setLocalExpanded((v) => !v)}>
        <span aria-hidden="true" className="cm-conv-tool-glyph">{GLYPHS[model.state]}</span>
        <span className="cm-conv-sr-only">{model.stateLabel}</span>
        <span className={`cm-conv-tool-state cm-conv-tool-state--${model.state}`}>
          {model.stateLabel}
        </span>
        {summaryNode}
        {model.orphan ? <span className="cm-conv-tool-tag">orphan result</span> : null}
        {model.unknownTool ? <span className="cm-conv-tool-tag">generic</span> : null}
        {model.durationLabel !== undefined ? (
          <span className={`cm-conv-tool-duration${dimDuration ? ' cm-conv-dim' : ''}`}>
            {model.durationLabel}
          </span>
        ) : null}
        {model.approvalOutcome !== undefined ? (
          <span className="cm-conv-tool-shield" title={`Approval: ${model.approvalOutcome}`}>
            ⛨<span className="cm-conv-sr-only">approval {model.approvalOutcome}</span>
          </span>
        ) : null}
        {model.hasContent ? (
          <span aria-hidden="true" className="cm-conv-chevron">
            {expanded ? '▾' : '▸'}
          </span>
        ) : null}
      </button>
      {expanded && model.hasContent ? (
        <div id={bodyId}>
          <ExpandedBody model={model} expandHint={props.expandHint} />
        </div>
      ) : null}
    </div>
  );
});
