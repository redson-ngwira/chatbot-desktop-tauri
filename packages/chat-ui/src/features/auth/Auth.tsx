import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, Mail } from 'lucide-react';
import { api, post } from '../../shared/lib/api';
import { isNativeClient, openClientGoogleSignIn } from '../../shared/lib/client';
import type { User } from '../../shared/types';
import Modal from '../../shared/ui/Modal';
import type { AuthOptions } from './options';
import BrandMark from '../../shared/brand/BrandMark';
import GoogleMark from './GoogleMark';

type Mode = 'email' | 'password' | 'register' | 'reset' | 'code' | 'desktop-google';
export default function Auth({
  onClose,
  onSuccess,
  registration,
  initialSignup = false,
  beforeRedirect,
}: {
  onClose: () => void;
  onSuccess: (user: User) => void;
  registration: boolean;
  initialSignup?: boolean;
  beforeRedirect?: () => void;
}) {
  const [options, setOptions] = useState<AuthOptions>();
  const [mode, setMode] = useState<Mode>(initialSignup && registration ? 'register' : 'password');
  const [email, setEmail] = useState('');
  const [step, setStep] = useState(false);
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
  const desktopProof = useRef('');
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
        setMode(value.emailCode ? 'email' : initialSignup && registration ? 'register' : 'password');
      })
      .catch(() =>
        setError('Sign-in options could not be loaded. You can still use your password.'),
      );
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [initialSignup, registration]);
  useEffect(() => {
    if (mode !== 'code') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mode]);
  function change(next: Mode) {
    request.current?.abort();
    setStep(false);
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
    if (busy) return;
    setError('');
    if (!step && (mode === 'register' || mode === 'password')) {
      setStep(true);
      return;
    }
    if (mode === 'register' && new TextEncoder().encode(password).length > 72) {
      setError('Use a shorter password. The maximum is 72 bytes.');
      return;
    }
    setBusy(true);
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
              ...post(mode === 'register' ? { name: 'New member', email, password } : { email, password }),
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
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setRedirecting(true);
    setError('');
    try {
      if (isNativeClient()) {
        const hex = (value: Uint8Array) => Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
        const proof = hex(crypto.getRandomValues(new Uint8Array(32)));
        const proofHash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof))));
        const { url } = await api<{ url: string }>('/auth/google/desktop/start', {
          ...post({ proofHash }), signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        await openClientGoogleSignIn(url);
        desktopProof.current = proof;
        setMode('desktop-google');
        setCode('');
        setBusy(false);
        setRedirecting(false);
        return;
      }
      const result = await api<{ url: string }>(
        '/auth/google/start',
        { ...post({ intent: 'login', password: '' }), signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        beforeRedirect?.();
        window.location.assign(result.url);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setError((error as Error).message);
      setBusy(false);
      setRedirecting(false);
    } finally {
      if (request.current === controller) request.current = null;
    }
  }
  async function finishDesktopGoogle(event: FormEvent) {
    event.preventDefault();
    if (busy || !desktopProof.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const user = await api<User>('/auth/google/desktop/finish', {
        ...post({ proof: desktopProof.current, code }), signal: controller.signal,
      });
      desktopProof.current = '';
      onSuccess(user);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setError(failure instanceof Error ? failure.message : 'Google sign-in could not be completed.');
    } finally {
      setBusy(false);
    }
  }
  if (mode === 'desktop-google') return (
    <Modal title="Finish Google sign-in" onClose={onClose} className="auth-dialog">
      <p className="modal-description">Finish signing in in your browser, then enter the one-time code shown there.</p>
      <form className="form-stack" onSubmit={(event) => void finishDesktopGoogle(event)}>
        <label>
          Sign-in code
          <input required autoFocus autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}
            minLength={12} maxLength={12} pattern="[a-fA-F0-9]{12}" value={code}
            onChange={(event) => setCode(event.target.value.trim())} />
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button className="primary-button" disabled={busy} type="submit">Sign in</button>
        <button className="text-link" disabled={busy} type="button" onClick={() => {
          desktopProof.current = '';
          change(options?.emailCode ? 'email' : 'password');
        }}><ArrowLeft size={14} /> Back to sign-in</button>
      </form>
    </Modal>
  );
  const page = !isNativeClient();
  const title =
    mode === 'code'
      ? 'Check your email'
      : mode === 'reset'
        ? 'Reset your password'
        : mode === 'register'
          ? 'Create your account'
          : 'Log in to Redchats';
  const form = (
    <>
      <div className="auth-brand">
        <BrandMark size={36} decorative />
        <span>Redchats</span>
      </div>
      {page && <h1>{title}</h1>}
      <p className="modal-description">
        {mode === 'code'
          ? `Enter the 8-digit code sent to ${email}. It expires in 10 minutes.`
          : mode === 'reset'
            ? 'We’ll send a code to verify that this account belongs to you.'
            : step ? email : mode === 'register' ? 'Save your chats and pick up on any device.' : 'Continue your conversations, wherever you are.'}
      </p>
      {!step && mode !== 'code' && mode !== 'reset' && options?.google && (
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
        {mode !== 'code' && !step && (
          <label>
            Email address
            <input
              autoFocus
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
              autoFocus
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
        {((step && (mode === 'password' || mode === 'register')) ||
          (mode === 'code' && purpose === 'reset')) && (
          <label>
            {mode === 'password' ? 'Password' : 'New password'}
            <span className="password-field">
              <input
                autoFocus={step}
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
        {step && mode === 'password' && options?.emailCode && (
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
          ) : !step && (mode === 'register' || mode === 'password') ? (
            'Continue'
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
            'Log in'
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
          {step && <button className="text-link" disabled={busy} onClick={() => change(mode)}>Use another email</button>}
          {!step && options?.emailCode && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => change(mode === 'email' ? 'password' : 'email')}
            >
              {mode === 'email' ? 'Use a password instead' : 'Use an email code instead'}
            </button>
          )}
          {!step && registration && !options?.emailCode && (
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
    </>
  );
  if (!page) return <Modal title={title} onClose={onClose} className="auth-dialog">{form}</Modal>;
  return (
    <main className="account-page">
      <button className="account-back" onClick={onClose}><ArrowLeft size={18} /> Back to chat</button>
      <section aria-label={title} className="account-form">{form}</section>
    </main>
  );
}
