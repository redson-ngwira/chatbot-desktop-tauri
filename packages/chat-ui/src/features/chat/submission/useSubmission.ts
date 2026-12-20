import { useEffect, useRef, useState } from 'react';
import { api, APIError, post } from '../../../shared/lib/api';
import { hasServerFeature } from '../../../shared/lib/client';
import type { WorkRun } from '../useWorkRun';

type Attempt = {
  owner: string;
  key: string;
  // Optional after reload. Only the opaque key goes into tab storage.
  body?: string;
  draft?: string;
  stopRequested?: boolean;
  conversation?: string;
};

export type Recovery = {
  attempt: Attempt;
  state: 'checking' | 'uncertain' | 'missing' | 'accepted';
  run?: WorkRun;
};

const storageKey = (owner: string) => 'redchats.work.request.v1.' + owner;

function restored(owner: string) {
  try {
    const key = sessionStorage.getItem(storageKey(owner));
    if (key && /^[a-f0-9-]{36}$/i.test(key)) return { owner, key };
  } catch {
    // Cookie-only and embedded clients can disable tab storage.
  }
}

function remember(attempt: Attempt, remove = false) {
  try {
    const name = storageKey(attempt.owner);
    if (!remove) sessionStorage.setItem(name, attempt.key);
    else if (sessionStorage.getItem(name) === attempt.key) sessionStorage.removeItem(name);
  } catch {
    // In-memory recovery remains available during this session.
  }
}

function validRun(run: WorkRun | null | undefined): run is WorkRun {
  return (
    !!run &&
    typeof run.id === 'string' &&
    /^[a-zA-Z0-9_-]+$/.test(run.id) &&
    typeof run.conversationId === 'string' &&
    /^[a-zA-Z0-9_-]+$/.test(run.conversationId) &&
    ['queued', 'running', 'completed', 'failed', 'cancelled', 'interrupted'].includes(run.state)
  );
}

async function lookup(attempt: Attempt, signal: AbortSignal) {
  const result = await api<{ run: WorkRun | null }>('/work/requests/lookup', {
    ...post({ requestId: attempt.key }),
    signal,
    cache: 'no-store',
  });
  if (result.run === null) return null;
  if (!validRun(result.run)) throw new Error('Invalid task receipt.');
  if (attempt.conversation && result.run.conversationId !== attempt.conversation) {
    throw new Error('This task belongs to another conversation.');
  }
  return result.run;
}

export function useSubmission(owner: string) {
  const [notice, setNotice] = useState<Recovery>();
  const current = useRef<Attempt | undefined>(undefined);
  const checking = useRef<AbortController | undefined>(undefined);
  const account = useRef(owner);
  account.current = owner;

  function matches(attempt: Attempt) {
    return account.current === attempt.owner && current.current === attempt;
  }

  function clear(attempt: Attempt) {
    if (!matches(attempt)) return;
    checking.current?.abort();
    remember(attempt, true);
    current.current = undefined;
    setNotice(undefined);
  }

  async function check(attempt: Attempt) {
    if (!matches(attempt)) return;
    checking.current?.abort();
    const controller = new AbortController();
    checking.current = controller;
    const timer = setTimeout(() => controller.abort(), 12000);
    setNotice({ attempt, state: 'checking' });
    try {
      const found = await lookup(attempt, controller.signal);
      if (checking.current !== controller || !matches(attempt)) return;
      if (found) setNotice({ attempt, state: 'accepted', run: found });
      else setNotice({ attempt, state: 'missing' });
      return found;
    } catch {
      if (checking.current === controller && matches(attempt))
        setNotice({ attempt, state: 'uncertain' });
    } finally {
      clearTimeout(timer);
    }
  }

  useEffect(() => {
    setNotice(undefined);
    const attempt = owner ? restored(owner) : undefined;
    current.current = attempt;
    if (attempt) void check(attempt);
    return () => {
      current.current = undefined;
      checking.current?.abort();
    };
  }, [owner]);

  const recovery = notice?.attempt.owner === owner ? notice : undefined;
  useEffect(() => {
    if (recovery?.state !== 'uncertain') return;
    const reconnect = () => {
      void check(recovery.attempt);
    };
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, [recovery]);

  async function send(path: string, input: object, draft: string, conversation: string) {
    const body = JSON.stringify([path, input]);
    const prior = current.current;
    if (
      prior &&
      (prior.owner !== owner || prior.body !== body || (notice && notice.state !== 'missing'))
    ) {
      throw new Error('Check the previous Work request before starting another task.');
    }
    const attempt: Attempt = prior ?? {
      owner,
      key: crypto.randomUUID(),
      body,
      draft,
      conversation,
    };
    current.current = attempt;
    const supported = hasServerFeature('work-request-lookup') || !!restored(owner);
    if (supported) remember(attempt);
    setNotice(undefined);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const run = await api<WorkRun>(path, {
        ...post({ ...input, requestId: attempt.key }),
        signal: controller.signal,
      });
      if (!validRun(run) || (conversation && run.conversationId !== conversation))
        throw new Error('Invalid task receipt.');
      if (!matches(attempt)) return;
      setNotice({ attempt, state: 'accepted', run });
      return run;
    } catch (error) {
      if (!matches(attempt)) return;
      if (
        !prior &&
        error instanceof APIError &&
        [400, 401, 403, 404, 409, 413, 422, 429].includes(error.status)
      ) {
        clear(attempt);
        throw error;
      }
      if (supported) return (await check(attempt)) ?? undefined;
      setNotice({ attempt, state: 'missing' });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    send,
    recovery,
    markStopRequested() {
      const attempt = current.current;
      if (!attempt || !matches(attempt)) return;
      attempt.stopRequested = true;
      setNotice((previous) => (previous?.attempt === attempt ? { ...previous } : previous));
    },
    check,
    clear,
    accepted() {
      return current.current;
    },
  };
}
