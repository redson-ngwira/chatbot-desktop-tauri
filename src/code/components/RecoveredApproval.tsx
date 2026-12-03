import { useState } from 'react';
import { buildApproval } from '../api';
import type { ToolCall } from '../types';

interface Props {
  call: ToolCall;
  projectReady: boolean;
  modelReady: boolean;
  onApprove: () => void;
  onDiscard: () => Promise<void>;
}

export default function RecoveredApproval({
  call, projectReady, modelReady, onApprove, onDiscard,
}: Props) {
  const request = buildApproval(call);
  const [discarding, setDiscarding] = useState(false);

  async function discard() {
    setDiscarding(true);
    try {
      await onDiscard();
    } finally {
      setDiscarding(false);
    }
  }

  return (
    <section className="approval-card" aria-label="Restored approval">
      <p className="approval-title">Approval recovered</p>
      <p className="approval-detail">This action was waiting for your decision when the previous run ended.</p>
      <p className="approval-title">{request.prompt}</p>
      <p className="approval-detail">{request.detail}</p>
      {request.command && <pre className="approval-command approval-command-args">{request.command}</pre>}
      <details>
        <summary>Exact tool arguments</summary>
        <pre className="approval-command approval-command-args">{call.arguments}</pre>
      </details>
      {!modelReady && <p className="approval-detail">Choose an available model to approve and continue.</p>}
      <div className="approval-actions">
        <button type="button" onClick={() => void discard()} disabled={discarding}>Discard approval</button>
        <button type="button" className="approval-submit" disabled={!projectReady || !modelReady || discarding}
          onClick={onApprove}>Approve once and continue</button>
      </div>
    </section>
  );
}
