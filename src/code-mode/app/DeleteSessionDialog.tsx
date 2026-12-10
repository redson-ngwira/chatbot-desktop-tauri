import { useEffect, useRef, useState } from 'react';
import type { SessionItem } from './data.ts';
import './deleteSession.css';

export default function DeleteSessionDialog({ session, onCancel, onConfirm }: {
  session: SessionItem;
  onCancel(): void;
  onConfirm(): Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  async function confirm() {
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
    } catch (failure) {
      setError(String(failure));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="cm-delete-session" aria-labelledby="cm-delete-session-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
      <h2 id="cm-delete-session-title">Delete conversation?</h2>
      <p>This permanently deletes “{session.title}” and its messages.</p>
      {error ? <p role="alert">{error}</p> : null}
      <footer>
        <button type="button" autoFocus disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" disabled={busy} onClick={() => void confirm()}>
          {busy ? 'Deleting…' : 'Delete'}
        </button>
      </footer>
    </dialog>
  );
}
