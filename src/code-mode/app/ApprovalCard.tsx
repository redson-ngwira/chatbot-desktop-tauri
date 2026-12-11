import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { AgentPendingApproval, PendingApprovalDecision } from './tauriApproval.ts';
import './approval.css';

/** Resolve the exact command and wait for the host turn result. */
export default function ApprovalCard({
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
        <button type="button" className="cm-approval-approve" disabled={busy}
          onClick={() => decide('session')}>Allow this command in this session</button>
        <button type="button" className="cm-approval-approve" disabled={busy}
          onClick={() => {
            if (window.confirm('Automatically run eligible workspace commands in the sandbox for this session?')) {
              decide('sandbox-session');
            }
          }}>Auto-run in sandbox</button>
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
