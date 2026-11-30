import Reauthenticate from '../../auth/Reauthenticate';
import { useCallback, useState } from 'react';
import { accountAPI } from '../api';
import { SettingsNotice, SettingsSection } from './SettingsSection';
export default function DeleteAccount({
  email,
  onDeleted,
}: {
  email: string;
  onDeleted: () => void;
}) {
  const [verificationKey, setVerificationKey] = useState(0);
  const [verified, setVerified] = useState(false);
  const onVerified = useCallback(() => setVerified(true), []);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true);
    setError('');
    try {
      await accountAPI.delete(verified ? '' : password, confirmation);
      onDeleted();
    } catch (e) {
      setVerified(false);
      setVerificationKey((value) => value + 1);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsSection
      title="Delete account"
      description="Permanently remove your account, conversations, files and saved memories from this server."
    >
      {open ? (
        <form
          className="form-stack settings-confirm"
          onSubmit={(e) => {
            e.preventDefault();
            void remove();
          }}
        >
          <p>
            This cannot be undone. Export your data first if you want to keep a copy. This does not
            remove copies held in backups or by model providers.
          </p>
          <label>
            Type your account email
            <input
              value={confirmation}
              autoComplete="off"
              required
              disabled={busy}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder={email}
            />
          </label>
          {!verified && (
            <label>
              Confirm your password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                required
                maxLength={72}
                disabled={busy}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <Reauthenticate key={verificationKey} onVerified={onVerified} />
          <SettingsNotice error={error} />
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setPassword('');
                setConfirmation('');
                setError('');
              }}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              disabled={busy || confirmation !== email || (!verified && !password)}
            >
              {busy ? 'Deleting account…' : 'Permanently delete account'}
            </button>
          </div>
        </form>
      ) : (
        <button className="danger-button small" onClick={() => setOpen(true)}>
          Delete account…
        </button>
      )}
    </SettingsSection>
  );
}
