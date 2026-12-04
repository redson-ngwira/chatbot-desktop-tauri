import { useCallback, useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { Session } from '../../shared/types';
import { defaultModel } from '../../shared/lib/models';
import { hasServerFeature, isNativeClient } from '../../shared/lib/client';
import type { Dispatch, SetStateAction } from 'react';

export function useSession(onModels: Dispatch<SetStateAction<string>>) {
  const [session, setSession] = useState<Session | null>(null);
  const [bootError, setBootError] = useState('');
  const native = isNativeClient();
  const [online, setOnline] = useState(() => !native || navigator.onLine);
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
      const deferCatalog = native && !hasServerFeature('model-catalog');
      const s = await workspace.session(request.signal, !deferCatalog);
      if (request.signal.aborted) return;
      setSession(s);
      onModels((current) => current || defaultModel(s));
      if (deferCatalog) void refreshModels().catch(() => undefined);
      return s;
    } catch {
      if (request.signal.aborted) return;
      setBootError('Redchats couldn’t connect. Try opening your workspace again.');
    }
  }, [native, onModels, refreshModels]);
  useEffect(() => {
    if (!native || navigator.onLine) void boot();
    if (!native) return () => startup.current?.abort();

    const reconnect = () => {
      setOnline(true);
      void boot();
    };
    const disconnect = () => {
      setOnline(false);
      startup.current?.abort();
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', disconnect);
    return () => {
      startup.current?.abort();
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', disconnect);
    };
  }, [boot, native]);
  return { session, setSession, bootError, online, boot, refreshModels };
}
