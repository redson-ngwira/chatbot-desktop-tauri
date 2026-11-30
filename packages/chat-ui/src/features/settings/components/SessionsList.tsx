import { useEffect, useState } from 'react';
import { Monitor, LogOut } from 'lucide-react';
import { accountAPI } from '../api';
import type { AccountSession } from '../types';
import { SettingsNotice, SettingsSection } from './SettingsSection';
export default function SessionsList({ revision }: { revision: number }) {
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    accountAPI
      .sessions(abort.signal)
      .then(setSessions)
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [revision]);
  async function revoke(id: string) {
    setBusy(id);
    setError('');
    setNotice('');
    try {
      await accountAPI.revoke(id);
      setSessions((old) =>
        id === 'others' ? old.filter((item) => item.current) : old.filter((item) => item.id !== id),
      );
      setConfirm(false);
      setNotice(id === 'others' ? 'Other devices signed out.' : 'Device signed out.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <SettingsSection
      title="Signed-in devices"
      description="Sessions stay signed in until they expire or you sign them out."
    >
      {loading ? (
        <p role="status">Loading devices…</p>
      ) : (
        <div className="sessions-list">
          {sessions.map((item) => (
            <div className="session-item" key={item.id}>
              <Monitor size={19} />
              <div>
                <strong>{item.device}</strong>
                <p>
                  {item.createdAt
                    ? `Signed in ${new Date(item.createdAt * 1000).toLocaleDateString()}`
                    : 'Signed in before this update'}
                </p>
              </div>
              {item.current ? (
                <span className="settings-badge">This device</span>
              ) : (
                <button
                  className="secondary-button small"
                  aria-label={`Sign out ${item.device}`}
                  disabled={!!busy}
                  onClick={() => void revoke(item.id)}
                >
                  <LogOut size={14} />
                  {busy === item.id ? 'Signing out…' : 'Sign out'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <SettingsNotice error={error} notice={notice} />
      {confirm ? (
        <div className="settings-confirm">
          <p>Sign out every other device? You will stay signed in here.</p>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              disabled={!!busy}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={!!busy}
              onClick={() => void revoke('others')}
            >
              {busy ? 'Signing out…' : 'Sign out other devices'}
            </button>
          </div>
        </div>
      ) : (
        <button
          className="secondary-button small"
          disabled={loading || !!busy || !sessions.some((item) => !item.current)}
          onClick={() => setConfirm(true)}
        >
          Sign out other devices
        </button>
      )}
    </SettingsSection>
  );
}
