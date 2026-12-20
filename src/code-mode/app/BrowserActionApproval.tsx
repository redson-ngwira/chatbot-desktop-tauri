import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauriEnvironment } from './tauriEnv.ts';
import type { SessionItem } from './data.ts';
import './browserActionApproval.css';

interface Approval {
  id: number;
  sessionId: string;
  origin: string;
  description: string;
}

const APPROVAL_CHANGED = 'code:browser-action-approval';
const readApproval = () => invoke<Approval | null>('code_browser_pending_approval');

export default function BrowserActionApproval({ sessions }: { sessions: SessionItem[] }) {
  const [request, setRequest] = useState<Approval | null>(null);
  const [sending, setSending] = useState<number>();
  const [error, setError] = useState<{ id: number; detail: string }>();

  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let sequence = 0;
    const refresh = async () => {
      const current = ++sequence;
      try {
        const pending = await readApproval();
        if (active && current === sequence) setRequest(pending);
      } catch {
        if (active && current === sequence) setRequest(null);
      }
    };
    const ready = listen(APPROVAL_CHANGED, () => void refresh());
    void ready.then(() => { if (active) void refresh(); }).catch(() => undefined);
    return () => {
      active = false;
      void ready.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);

  if (!request) return null;
  const conversation = sessions.find((session) => session.id === request.sessionId);
  const submit = async (allow: boolean) => {
    setSending(request.id);
    setError(undefined);
    try {
      await invoke('code_decide_browser_action', { id: request.id, sessionId: request.sessionId, allow });
      setRequest((current) => current?.id === request.id ? null : current);
    } catch (failure) {
      setError({ id: request.id, detail: String(failure) });
    } finally {
      setSending((current) => current === request.id ? undefined : current);
    }
  };

  return (
    <section className="cm-browser-approval" aria-label="Browser action approval" aria-live="polite">
      <div key={request.id}>
        <strong>{request.description}</strong>
        <code dir="ltr" tabIndex={0}>{request.origin}</code>
        {conversation && <p>Session · <bdi>{conversation.title}</bdi></p>}
        {error?.id === request.id ? <p role="alert">{error.detail}</p> : null}
      </div>
      <button type="button" disabled={sending === request.id} onClick={() => void submit(false)}>Deny</button>
      <button type="button" className="cm-browser-approve" disabled={sending === request.id}
        onClick={() => void submit(true)}>Allow once</button>
    </section>
  );
}
