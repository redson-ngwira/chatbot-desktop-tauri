import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, Mail } from 'lucide-react';
import { api, post } from '../../shared/lib/api';
import type { User } from '../../shared/types';
import Modal from '../../shared/ui/Modal';
import type { AuthOptions } from './options';
import BrandMark from '../../shared/brand/BrandMark';
import GoogleMark from './GoogleMark';

type Mode = 'email' | 'password' | 'register' | 'reset' | 'code';
export default function Auth({
  onClose,
  onSuccess,
  registration,
}: {
  onClose: () => void;
  onSuccess: (user: User) => void;
  registration: boolean;
}) {
  const [options, setOptions] = useState<AuthOptions>();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [purpose, setPurpose] = useState<'login' | 'reset'>('login');
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    // Returning from Google's account screen via Back can restore this page
    // from the browser's memory with its old disabled button state.
    const restore = () => {
      setBusy(false);
      setRedirecting(false);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api<AuthOptions>('/auth/options', { signal: controller.signal })
      .then((value) => {
        setOptions(value);
        setMode(value.emailCode ? 'email' : 'password');
      })
      .catch(() =>
        setError('Sign-in options could not be loaded. You can still use your password.'),
      );
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (mode !== 'code') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mode]);
  function change(next: Mode) {
    request.current?.abort();
    setMode(next);
    setError('');
    setPassword('');
    setCode('');
    setVisible(false);
  }
  async function startCode(selected: 'login' | 'reset') {
    const response = await api<{ challengeId: string }>('/auth/email/start', {
      ...post({ email, purpose: selected }),
      signal: request.current?.signal,
    });
    setPurpose(selected);
    setChallenge(response.challengeId);
    setCode('');
    setResendAt(Date.now() + 60000);
    setNow(Date.now());
    setMode('code');
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    request.current = new AbortController();
    try {
      if (mode === 'email' || mode === 'reset') {
        await startCode(mode === 'reset' ? 'reset' : 'login');
        return;
      }
      const user =
        mode === 'code'
          ? await api<User>('/auth/email/verify', {
              ...post({
                challengeId: challenge,
                code,
                password: purpose === 'reset' ? password : '',
              }),
              signal: request.current.signal,
            })
          : await api<User>(`/auth/${mode === 'register' ? 'register' : 'login'}`, {
              ...post(mode === 'register' ? { name, email, password } : { email, password }),
              signal: request.current.signal,
            });
      onSuccess(user);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function google() {
    setBusy(true);
    setRedirecting(true);
    setError('');
    try {
      const result = await api<{ url: string }>(
        '/auth/google/start',
        post({ intent: 'login', password: '' }),
      );
      window.location.assign(result.url);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
      setRedirecting(false);
    }
  }
  const title =
    mode === 'code'
      ? 'Check your email'
      : mode === 'reset'
        ? 'Reset your password'
        : mode === 'register'
          ? 'Create your account'
          : 'Welcome to Redchats';
  return (
    <Modal
      title={title}
      onClose={() => {
        request.current?.abort();
        onClose();
      }}
      className="auth-dialog"
    >
      <div className="auth-brand">
        <BrandMark size={36} decorative />
        <span>Redchats</span>
      </div>
      <p className="modal-description">
        {mode === 'code'
          ? `Enter the 8-digit code sent to ${email}. It expires in 10 minutes.`
          : mode === 'reset'
            ? 'We’ll send a code to verify that this account belongs to you.'
            : 'Continue your conversations, wherever you are.'}
      </p>
      {mode !== 'code' && mode !== 'reset' && options?.google && (
        <>
          <button
            type="button"
            className="auth-provider-button"
            disabled={busy}
            onClick={() => void google()}
          >
            <GoogleMark />
            {redirecting ? 'Opening Google…' : 'Continue with Google'}
          </button>
          <div className="auth-divider">
            <span>or</span>
          </div>
        </>
      )}
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        {mode === 'register' && (
          <label>
            Name
            <input
              required
              autoComplete="name"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
            />
          </label>
        )}
        {mode !== 'code' && (
          <label>
            Email address
            <input
              data-autofocus
              type="email"
              required
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy}
            />
          </label>
        )}
        {mode === 'code' && (
          <label>
            Verification code
            <input
              data-autofocus
              className="verification-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{8}"
              maxLength={8}
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
              disabled={busy}
            />
          </label>
        )}
        {(mode === 'password' ||
          mode === 'register' ||
          (mode === 'code' && purpose === 'reset')) && (
          <label>
            {mode === 'password' ? 'Password' : 'New password'}
            <span className="password-field">
              <input
                required
                type={visible ? 'text' : 'password'}
                autoComplete={mode === 'password' ? 'current-password' : 'new-password'}
                minLength={mode === 'password' ? 1 : 10}
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
              />
              <button
                className="icon-button"
                type="button"
                onClick={() => setVisible(!visible)}
                aria-label={visible ? 'Hide password' : 'Show password'}
              >
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>
        )}
        {mode === 'password' && options?.emailCode && (
          <button className="text-link auth-forgot" type="button" onClick={() => change('reset')}>
            Forgot password?
          </button>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={busy}>
          {busy ? (
            <LoaderCircle className="spin" size={18} />
          ) : mode === 'code' ? (
            purpose === 'reset' ? (
              'Reset password and sign in'
            ) : (
              'Verify and continue'
            )
          ) : mode === 'register' ? (
            'Create account'
          ) : mode === 'reset' ? (
            'Send reset code'
          ) : mode === 'email' ? (
            <>
              <Mail size={17} />
              Continue with email
            </>
          ) : (
            'Continue with email'
          )}
        </button>
      </form>
      {mode === 'code' ? (
        <div className="auth-secondary">
          <button
            className="text-link"
            disabled={busy || now < resendAt}
            onClick={() => {
              setBusy(true);
              setError('');
              void startCode(purpose)
                .catch((error) => setError(error.message))
                .finally(() => setBusy(false));
            }}
          >
            {now < resendAt
              ? `Resend code in ${Math.ceil((resendAt - now) / 1000)}s`
              : 'Resend code'}
          </button>
          <button
            className="text-link"
            disabled={busy}
            onClick={() => change(options?.emailCode ? 'email' : 'password')}
          >
            <ArrowLeft size={14} />
            Use another email
          </button>
        </div>
      ) : (
        <div className="auth-secondary">
          {options?.emailCode && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => change(mode === 'email' ? 'password' : 'email')}
            >
              {mode === 'email' ? 'Use a password instead' : 'Use an email code instead'}
            </button>
          )}
          {registration && !options?.emailCode && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => change(mode === 'register' ? 'password' : 'register')}
            >
              {mode === 'register' ? 'Already have an account? Log in' : 'Create an account'}
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}
