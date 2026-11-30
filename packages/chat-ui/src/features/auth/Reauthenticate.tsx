import { useEffect, useState } from 'react';
import { api, post } from '../../shared/lib/api';
import type { AuthOptions } from './options';

export default function Reauthenticate({ onVerified }: { onVerified: () => void }) {
  const [options, setOptions] = useState<AuthOptions>();
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api<AuthOptions>('/auth/options', { signal: controller.signal })
      .then((value) => {
        setOptions(value);
        if (value.fresh) onVerified();
      })
      .catch(() => {});
    return () => controller.abort();
  }, [onVerified]);
  async function verify() {
    setBusy(true);
    setError('');
    try {
      if (!challenge) {
        const result = await api<{ challengeId: string }>(
          '/auth/email/start',
          post({ email: '', purpose: 'reauth' }),
        );
        setChallenge(result.challengeId);
      } else {
        await api('/auth/email/verify', post({ challengeId: challenge, code, password: '' }));
        setOptions((value) => (value ? { ...value, fresh: true } : value));
        onVerified();
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function google() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ url: string }>(
        '/auth/google/start',
        post({ intent: 'reauth', password: '' }),
      );
      location.assign(result.url);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  if (!options || options.fresh) return null;
  return (
    <div className="reauthenticate">
      {options.emailCode && (
        <>
          <p className="field-help">
            You can verify with an email code instead of your current password.
          </p>
          {challenge && (
            <label>
              Email verification code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                disabled={busy}
              />
            </label>
          )}
          <button
            className="secondary-button small"
            type="button"
            disabled={busy || (!!challenge && code.length !== 8)}
            onClick={() => void verify()}
          >
            {busy ? 'Verifying…' : challenge ? 'Verify identity' : 'Email a verification code'}
          </button>
        </>
      )}
      {options.googleLinked && (
        <button
          className="secondary-button small"
          type="button"
          disabled={busy}
          onClick={() => void google()}
        >
          Verify with Google
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
