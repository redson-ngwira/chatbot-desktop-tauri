import { useRef, useState } from 'react';
import type { HistoryInput } from './types';
import { historyAPI } from './api';
import './history.css';
export default function HistoryConfirmation({
  input,
  count,
  onCancel,
  onDone,
}: {
  input: HistoryInput;
  count: number;
  onCancel: () => void;
  onDone: (affected: number) => void;
}) {
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const verb =
    input.action === 'archive' ? 'Archive' : input.action === 'restore' ? 'Restore' : 'Delete';
  const phrase =
    input.scope !== 'selected'
      ? `${input.action.toUpperCase()} ALL`
      : input.action === 'delete'
        ? 'DELETE'
        : '';
  async function submit() {
    if (inFlight.current || confirmation !== phrase) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await historyAPI.manage({ ...input, confirmation });
      onDone(result.affected);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <form
      className="history-confirmation"
      aria-label={`${verb} conversations confirmation`}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3>
        {verb}{' '}
        {input.scope === 'selected'
          ? `${count} selected conversations`
          : `all ${input.scope === 'all' ? '' : input.scope + ' '}conversations`}
        ?
      </h3>
      <p>
        {input.action === 'delete'
          ? 'This permanently deletes the conversations and their messages. It cannot be undone. Account files and saved memories remain separate.'
          : input.action === 'archive'
            ? 'Archived chats leave your sidebar and remain available in Archived chats. You can restore them later.'
            : 'Restored chats return to your sidebar. Their messages and original pin settings are kept.'}
      </p>
      {input.scope !== 'selected' && (
        <p className="field-help">
          Currently {count.toLocaleString()} chats. This applies to the matching chats when the
          server processes the request.
        </p>
      )}
      {phrase && (
        <label>
          Type <strong>{phrase}</strong> to confirm
          <input
            autoFocus
            aria-label="History confirmation"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button
          className={input.action === 'delete' ? 'danger-button' : 'primary-button'}
          disabled={busy || confirmation !== phrase}
        >
          {busy ? 'Applying…' : `${verb} conversations`}
        </button>
      </div>
    </form>
  );
}
