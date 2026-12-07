// Approval card anchored at its call site (C-14/C-15, keyboard K3)
// plus the C-47 question variant. Keys: ↑/↓ move, 1–4 SELECT only
// (never confirm), Enter submits the selected option, Esc is the
// declared skip (never a fall-through to interrupt). Digits inside
// the decline-reason field type text. The full command/path is
// always visible and click-to-edit FIRST: editing invalidates the
// ticket (re-ask; never approve an edited-by-silence target).
// Ticket-shaped choices only come from the bridge approval builder;
// decline reasons ride the actual decline choice. `cancelled` is
// recorded distinctly from skip via the optional onCancel seam.
// The C-47 question variant lives in QuestionCard.tsx (budget split).

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildApprovalPrompt, type ApprovalOption, type ApprovalWaiterOutcome,
} from '../bridge/approval.ts';
import type { GrantKeyDto } from '../bridge/shapes/run.ts';
import { useSurfaceStack } from '../shell/SurfaceStack.tsx';
import { guardKey } from './SubmitPlanner.ts';

export interface DecisionRequest {
  callId: string;
  tool: string;
  kind: string;
  prompt: string;
  detail: string;
  /** Full concrete target; always rendered in full. */
  target?: string;
  program?: string;
  argsPrefix?: string[];
  grantKey?: GrantKeyDto | null;
  options?: ApprovalOption[];
  /** MCP scope axes, when the host classifies the call as MCP. */
  mcpScope?: { axis: 'tool' | 'server'; duration: 'session' | 'permanent' };
  /** Full-access/YOLO picks need explicit acknowledgement (C-15). */
  fullAccess?: boolean;
  /** Grant propagation floor label, e.g. "Plan". */
  grantAppliesAbove?: string;
  recovered?: boolean;
}

export interface DecisionCardProps {
  request: DecisionRequest;
  onDecide(outcome: ApprovalWaiterOutcome, reason?: string): void | Promise<boolean | void> | boolean;
  /** Recorded as cancelled, distinctly from skip (mandatory on cancel). */
  onCancel?(): void;
  /** Fired when the target field is edited and the ticket voids. */
  onTargetEdited?(callId: string, editedTarget: string): void;
}

function useOptionalStack() {
  try { return useSurfaceStack(); } catch { return null; }
}

function scopeLine(option: ApprovalOption, request: DecisionRequest): string {
  switch (option.id) {
    case 'approve-once': return 'Run once — this call only.';
    case 'scoped-grant': {
      const gk = request.grantKey;
      if (gk?.type === 'edit-file') return `Permanent grant for ${gk.path} only — no other path.`;
      if (gk?.type === 'check-program') {
        return `Permanent grant for ${gk.program} ${gk.argsPrefix.join(' ')} — that program and argument prefix only.`;
      }
      return 'Permanent key-scoped grant for this path or program only.';
    }
    case 'decline-with-reason': return 'Deny this call; your reason goes to the model.';
    case 'skip': return 'Skip without recording an answer.';
  }
}

export function DecisionCard(props: DecisionCardProps) {
  const { request } = props;
  const stack = useOptionalStack();
  const surfaceId = `decision-${request.callId}`;
  useEffect(() => {
    stack?.pushSurface({
      id: surfaceId, kind: request.recovered === true ? 'recovered' : 'approval',
    });
    return () => stack?.closeSurface(surfaceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceId]);
  const options = request.options ?? buildApprovalPrompt({
    tool: request.tool,
    kind: request.kind === 'edit' || request.kind === 'check' ? request.kind : 'read',
    ...(request.target !== undefined ? { path: request.target } : {}),
    ...(request.program !== undefined ? { program: request.program } : {}),
    ...(request.argsPrefix !== undefined ? { argsPrefix: request.argsPrefix } : {}),
  }).options;
  const initialTarget = request.target ??
    (request.program !== undefined
      ? `${request.program}${request.argsPrefix?.length ? ` ${request.argsPrefix.join(' ')}` : ''}` : '');
  const [target, setTarget] = useState(initialTarget);
  const edited = target !== initialTarget;
  const [selected, setSelected] = useState(0);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [ack, setAck] = useState(false);
  const firstRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { firstRef.current?.focus({ preventScroll: true }); }, []);
  const selectedOption = options[selected];
  const submit = useCallback(async (option: ApprovalOption): Promise<void> => {
    if (submitting) return;
    if (edited && option.decision !== null && option.decision !== 'decline') {
      setError('Target edited — this approval is void. Nothing was approved; the tool will be re-asked.');
      return;
    }
    if (request.fullAccess === true && !ack && option.decision !== 'decline' && option.decision !== null) {
      setError('Tick the full-access acknowledgement first.');
      return;
    }
    setSubmitting(true); setError('');
    try {
      const ok = await props.onDecide(option.id,
        option.id === 'decline-with-reason' ? reason : undefined);
      if (ok === false) {
        setSubmitting(false);
        setError('The decision was not accepted — try again.');
      }
    } catch {
      setSubmitting(false);
      setError('The decision could not be sent — try again.');
    }
  }, [ack, edited, props, reason, request.fullAccess, submitting]);

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.defaultPrevented) return;
    if (stack !== null && !stack.receivesKeys(surfaceId)) return;
    const targetEl = e.target as HTMLElement;
    const inField = targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA';
    const guard = guardKey({
      key: e.key, isComposing: e.nativeEvent.isComposing,
      keyCode: e.nativeEvent.keyCode, repeat: e.repeat,
      defaultPrevented: e.defaultPrevented,
    });
    if (!guard.allowed) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      void submit(options.find((o) => o.id === 'skip') ?? selectedOption);
      return;
    }
    if (inField) return; // printable keys + digits type text (K3 exception)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setSelected((s) => Math.min(options.length - 1, Math.max(0, s + delta)));
      return;
    }
    if (/^[1-4]$/.test(e.key)) {
      e.preventDefault();
      setSelected(Math.min(options.length - 1, Number(e.key) - 1));
      return; // select only — never confirm
    }
    if (e.key === 'Enter' && selectedOption !== undefined) {
      e.preventDefault();
      void submit(selectedOption);
    }
  };

  return (
    <div className="cm-conv-decision" role="group"
      aria-label={request.recovered === true ? 'Recovered approval' : 'Approval needed'}
      data-recovered={request.recovered || undefined} onKeyDown={onKeyDown}>
      <p className="cm-conv-decision-prompt"><strong>{request.prompt}</strong></p>
      <p className="cm-conv-decision-detail">{request.detail}</p>
      {request.recovered === true ? (
        <p className="cm-conv-note">Recovered approval — re-asked with a fresh ticket; nothing was auto-approved.</p>
      ) : null}
      {initialTarget !== '' ? (
        <label className="cm-conv-decision-target">
          <span>Command / path (full — click to edit; editing voids this approval)</span>
          <input value={target} disabled={submitting}
            onChange={(e) => {
              setTarget(e.target.value);
              if (e.target.value !== initialTarget) props.onTargetEdited?.(request.callId, e.target.value);
            }} />
        </label>
      ) : null}
      {edited ? (
        <p className="cm-conv-decision-void" role="alert">
          Target edited — this ticket is void and will be re-asked. Approve options are disabled; Decline or Skip still work.
        </p>
      ) : null}
      {request.mcpScope !== undefined ? (
        <p className="cm-conv-note">
          MCP scope: {request.mcpScope.axis} · {request.mcpScope.duration}
        </p>
      ) : null}
      {request.fullAccess === true ? (
        <span className="cm-conv-decision-risk">
          <span>Full access relaxes permission checks for this run.</span>
          <label>
            <input type="checkbox" checked={ack} disabled={submitting}
              onChange={(e) => setAck(e.target.checked)} />
            I understand and accept the full-access risk
          </label>
        </span>
      ) : null}
      <div className="cm-conv-decision-options" role="listbox" aria-label="Approval options">
        {options.map((option, i) => {
          const approveDisabled = edited && option.decision !== null && option.decision !== 'decline';
          return (
            <button key={option.id} type="button" role="option"
              ref={i === 0 ? firstRef : undefined}
              aria-selected={i === selected}
              className={`cm-conv-decision-option${i === selected ? ' cm-conv-selected' : ''}`}
              disabled={submitting || approveDisabled}
              onClick={() => { setSelected(i); void submit(option); }}>
              <span className="cm-conv-decision-key">{i + 1}</span>
              <span>
                <strong>{option.label}</strong>
                <span className="cm-conv-decision-scope">{scopeLine(option, request)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {selectedOption?.id === 'decline-with-reason' ? (
        <label className="cm-conv-decision-reason">
          <span>Reason for declining (sent to the model)</span>
          <input value={reason} disabled={submitting} placeholder="Why decline?"
            onChange={(e) => setReason(e.target.value)} />
        </label>
      ) : null}
      {options.some((o) => o.id === 'scoped-grant') ? (
        <p className="cm-conv-note">
          A grant given here applies in {request.grantAppliesAbove ?? 'Plan'} and
          above — grants propagate plan &lt; default &lt; autoEdit &lt; yolo only.
        </p>
      ) : null}
      <div className="cm-conv-decision-foot">
        <span className="cm-conv-note">↑/↓ move · 1–4 select · Enter submits · Esc skips</span>
        {props.onCancel !== undefined ? (
          <button type="button" className="cm-conv-mini" disabled={submitting}
            onClick={() => props.onCancel?.()}>
            Cancel request (recorded as cancelled)
          </button>
        ) : null}
        {submitting ? <span role="status">Sending…</span> : null}
        {error !== '' ? <span role="alert" className="cm-conv-decision-void">{error}</span> : null}
      </div>
    </div>
  );
}
