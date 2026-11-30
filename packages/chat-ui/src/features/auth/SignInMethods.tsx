import { useEffect, useState } from 'react';
import { api, post } from '../../shared/lib/api';
import type { AuthOptions } from './options';
import { SettingsSection } from '../settings/components/SettingsSection';

export default function SignInMethods() {
  const [options, setOptions] = useState<AuthOptions>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<AuthOptions>('/auth/options', { signal: controller.signal })
      .then(setOptions)
      .catch(() => setError('Sign-in methods could not be loaded.'));
    return () => controller.abort();
  }, []);
  async function connect() {
    setBusy(true);
    setError('');
    try {
      const response = await api<{ url: string }>(
        '/auth/google/start',
        post({ intent: 'link', password }),
      );
      location.assign(response.url);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <SettingsSection
      title="Sign-in methods"
      description="Use the same account to keep your chats together."
    >
      {options && (
        <ul className="signin-methods">
          <li>
            Password <span>{options.hasPassword ? 'Available' : 'Not set'}</span>
          </li>
          {options.emailCode && (
            <li>
              Email verification code <span>Available</span>
            </li>
          )}
          {options.google && (
            <li>
              Google <span>{options.googleLinked ? 'Connected' : 'Not connected'}</span>
            </li>
          )}
        </ul>
      )}
      {options?.google && !options.googleLinked && options.hasPassword && (
        <div className="form-stack">
          <label>
            Current password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="button"
            className="secondary-button small"
            onClick={() => void connect()}
            disabled={busy || !password}
          >
            {busy ? 'Connecting…' : 'Connect Google'}
          </button>
        </div>
      )}
      {options?.google && !options.googleLinked && !options.hasPassword && (
        <p className="field-help">Set a password below before connecting another sign-in method.</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </SettingsSection>
  );
}
