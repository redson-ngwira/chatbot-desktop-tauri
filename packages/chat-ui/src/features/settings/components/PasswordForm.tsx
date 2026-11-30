import Reauthenticate from '../../auth/Reauthenticate';
import { useCallback, useState } from 'react';
import { accountAPI } from '../api';
import { SettingsNotice, SettingsSection } from './SettingsSection';
export default function PasswordForm({ onChanged }: { onChanged: () => void }) {
  const [verificationKey, setVerificationKey] = useState(0);
  const [verified, setVerified] = useState(false);
  const onVerified = useCallback(() => setVerified(true), []);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save() {
    setError('');
    setNotice('');
    if (next !== confirm) {
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await accountAPI.password(verified ? '' : current, next);
      setVerified(false);
      setVerificationKey((value) => value + 1);
      setCurrent('');
      setNext('');
      setConfirm('');
      setNotice('Password changed. Other devices have been signed out.');
      onChanged();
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
      title="Password"
      description="Changing your password signs out your other devices."
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset className="settings-fields form-stack" disabled={busy}>
          {!verified && (
            <label>
              Current password
              <input
                type="password"
                autoComplete="current-password"
                value={current}
                maxLength={72}
                required
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          )}
          <Reauthenticate key={verificationKey} onVerified={onVerified} />
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              value={next}
              minLength={10}
              maxLength={72}
              required
              onChange={(e) => setNext(e.target.value)}
            />
          </label>
          <label>
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              value={confirm}
              minLength={10}
              maxLength={72}
              required
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
        </fieldset>
        <SettingsNotice error={error} notice={notice} />
        <button className="primary-button small" disabled={busy}>
          {busy ? 'Changing password…' : 'Change password'}
        </button>
      </form>
    </SettingsSection>
  );
}
