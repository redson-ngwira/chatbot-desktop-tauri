// Reasoning disclosure row (C-30): collapsed Think row — summary
// first line (latest line while running, auto-scrolled in the
// expanded plain text), sr-only running state, expand = full plain
// text. Rendered ONLY when the backend reasoning field is present
// (normalizeReasoning returns null otherwise — absent field, no
// row, assistant content never carries reasoning text). The
// `visible` prop is the display toggle, independent of
// reasoning-effort selection (C-50). Mounting inside a step is the
// Timeline/StepGroup assembly's seam (not owned here); this row
// consumes `Turn.reasoning` values directly (landed B-C15 string
// or the C-30 spec object — see ReasoningRowModel).

import { useEffect, useRef, useState } from 'react';
import {
  collapsedReasoningText, normalizeReasoning,
  type ReasoningInput,
} from './ReasoningRowModel.ts';

export interface ReasoningRowProps {
  /** Turn.reasoning (B-C15 landed string, or C-30 spec object). */
  reasoning?: ReasoningInput;
  /** Live turn: latest-line collapse + sr running state. */
  running?: boolean;
  /** Display visibility toggle (separate from effort). Default true. */
  visible?: boolean;
  /** Expand-all transcript toggle (C-49) forces the expand open. */
  expandAll?: boolean;
}

export function ReasoningRow(props: ReasoningRowProps) {
  const normalized = normalizeReasoning(props.reasoning, {
    running: props.running === true,
    visible: props.visible !== false,
  });
  const [open, setOpen] = useState(false);
  const preRef = useRef<HTMLPreElement | null>(null);
  const expanded = props.expandAll === true || open;
  const running = normalized?.state === 'running';

  // Latest line auto-scrolled while running (expanded body only).
  useEffect(() => {
    if (running && expanded && preRef.current !== null) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [running, expanded, normalized?.fullText]);

  if (normalized === null) return null;
  return (
    <div className="cm-conv-reasoning" data-reasoning-state={normalized.state}>
      <button type="button" className="cm-conv-exploring-head"
        aria-expanded={expanded}
        onClick={() => setOpen((v) => !v)}>
        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        <span>Think</span>
        <span className="cm-conv-tool-summary">
          {collapsedReasoningText(normalized)}
        </span>
        {running ? (
          <span className="cm-conv-sr-only">Reasoning in progress</span>
        ) : null}
      </button>
      {expanded ? (
        <pre ref={preRef} className="cm-conv-body-pre cm-conv-reasoning-text">
          {normalized.fullText}
        </pre>
      ) : null}
    </div>
  );
}
