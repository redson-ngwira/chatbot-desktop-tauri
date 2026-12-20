import { useState } from 'react';
import type { Recovery } from './useSubmission';
import './recovery.css';

export default function WorkRecovery({
  recovery,
  disabled,
  onCheck,
  onOpen,
  onDismiss,
}: {
  recovery: Recovery;
  disabled: boolean;
  onCheck: () => void;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const checking = recovery.state === 'checking';
  const found = recovery.run;
  return (
    <aside className="work-recovery" aria-label="Work request">
      <span role="status">
        {!confirm &&
        recovery.attempt.stopRequested &&
        !checking &&
        (!found || (!found.cancelRequested && ['queued', 'running'].includes(found.state)))
          ? found
            ? 'Stop not confirmed. Open this task to check its status.'
            : 'Stop not confirmed. Check whether the task was saved.'
          : found
            ? 'Task saved. ' + found.title
            : checking
              ? 'Checking whether your task was saved…'
              : confirm
                ? 'A new request could repeat this task. Dismissing does not cancel it.'
                : recovery.state === 'missing' && recovery.attempt.body
                  ? 'No receipt yet. Send the same task again to reuse its request ID.'
                  : 'Couldn’t confirm this task. Check its status before sending it again.'}
      </span>
      {!checking && (
        <>
          {found ? (
            <button type="button" disabled={disabled} onClick={onOpen}>
              Open task
            </button>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setConfirm(false);
                onCheck();
              }}
            >
              Check again
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => (found || confirm ? onDismiss() : setConfirm(true))}
          >
            {confirm && !found ? 'Dismiss anyway' : 'Dismiss'}
          </button>
        </>
      )}
    </aside>
  );
}
