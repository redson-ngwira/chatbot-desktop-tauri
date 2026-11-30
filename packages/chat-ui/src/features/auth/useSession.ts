import { useCallback, useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { Session } from '../../shared/types';
import { defaultModel } from '../../shared/lib/models';
import { hasServerFeature } from '../../shared/lib/client';
import type { Dispatch, SetStateAction } from 'react';

export function useSession(onModels: Dispatch<SetStateAction<string>>) {
  const [session, setSession] = useState<Session | null>(null);
  const [bootError, setBootError] = useState('');
  const refreshing = useRef(false);
  const startup = useRef<AbortController | null>(null);
  const refreshModels = useCallback(async () => {
    if (refreshing.current || !hasServerFeature('model-discovery')) return;
    refreshing.current = true;
    try {
      const next = await workspace.session();
      setSession((previous) =>
        previous && previous.user?.id === next.user?.id
          ? {
              ...previous,
              models: next.models,
              modelCatalog: next.modelCatalog,
              configured: next.configured,
              capabilities: next.capabilities,
            }
          : previous,
      );
      onModels((current) => current || defaultModel(next));
    } finally {
      refreshing.current = false;
    }
  }, [onModels]);
  const boot = useCallback(async () => {
    startup.current?.abort();
    const request = new AbortController();
    startup.current = request;
    setBootError('');
    try {
      const s = await workspace.session(request.signal);
      if (request.signal.aborted) return;
      setSession(s);
      onModels((current) => current || defaultModel(s));
      return s;
    } catch {
      if (request.signal.aborted) return;
      setBootError('Redchats couldn’t connect. Try opening your workspace again.');
    }
  }, [onModels]);
  useEffect(() => {
    void boot();
    return () => startup.current?.abort();
  }, [boot]);
  return { session, setSession, bootError, boot, refreshModels };
}
