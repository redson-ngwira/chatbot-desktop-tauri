import { lazy, Suspense, useState } from 'react';
import BrandMark from '../../shared/brand/BrandMark';
import type { User } from '../../shared/types';
import EphemeralChat from '../chat/ephemeral/EphemeralChat';

const Auth = lazy(() => import('./Auth'));

type Props = {
  ready: boolean;
  registration: boolean;
  draft: string;
  setDraft: (text: string) => void;
  auth: boolean;
  setAuth: (open: boolean) => void;
  onSuccess: (user: User) => void;
  error: string;
  retry: () => void;
};

export default function GuestEntry(props: Props) {
  const [signup, setSignup] = useState(false);
  function open(create: boolean) {
    setSignup(create);
    props.setAuth(true);
  }
  return (
    <>
      <main className="guest-page" hidden={props.auth}>
        <header>
          <span><BrandMark size={28} decorative /> Redchats</span>
          <button disabled={!props.ready} onClick={() => open(false)}>Log in</button>
          {props.registration && <button className="primary-button" onClick={() => open(true)}>Sign up</button>}
        </header>
        <EphemeralChat mode="guest" initialDraft={props.draft} onDraft={props.setDraft}
          canSend={props.ready} onLogin={() => open(false)}
          onSignup={props.registration ? () => open(true) : undefined} />
        {props.error && <p role="alert">{props.error} <button onClick={props.retry}>Retry</button></p>}
      </main>
      {props.auth && (
        <Suspense fallback={<button className="account-back" onClick={() => props.setAuth(false)}>Back to chat</button>}>
          <Auth registration={props.registration} initialSignup={signup}
            onClose={() => props.setAuth(false)} onSuccess={props.onSuccess}
            beforeRedirect={() => {
              try {
                if (props.draft) sessionStorage.setItem('redchats:oauth-draft',
                  JSON.stringify({ text: props.draft, time: Date.now() }));
              } catch { /* Keep the regular sign-in path available. */ }
            }} />
        </Suspense>
      )}
    </>
  );
}
