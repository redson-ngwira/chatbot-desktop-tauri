import { useRef, useState } from 'react';
import { ArchiveRestore } from 'lucide-react';
import { historyAPI } from './api';
import './history.css';
export default function ArchivedNotice({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  async function restore() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await historyAPI.manage({ action: 'restore', scope: 'selected', ids: [id] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="archived-notice">
      <div>
        <strong>This conversation is archived</strong>
        <p>Restore it to send another message. Its saved messages are still available.</p>
      </div>
      <button className="secondary-button small" disabled={busy} onClick={() => void restore()}>
        <ArchiveRestore size={16} />
        {busy ? 'Restoring…' : 'Restore conversation'}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
