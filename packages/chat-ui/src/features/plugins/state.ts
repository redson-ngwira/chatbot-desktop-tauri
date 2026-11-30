import { useCallback, useEffect, useState } from 'react';
import { hasServerFeature } from '../../shared/lib/client';
import { pluginAPI } from './api';
import { usablePlugin } from './connectionStatus';
import type { PluginDirectory } from './types';
const changeEvent = 'chat:plugins-changed';
export function pluginsChanged(userId: string) {
  dispatchEvent(new CustomEvent(changeEvent, { detail: userId }));
}
export function usePlugins(userId?: string) {
  const supported = hasServerFeature('plugins');
  const creatorSupported = hasServerFeature('plugin-creator');
  const [version, setVersion] = useState(0),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false);
  const [data, setData] = useState<{ owner?: string; value: PluginDirectory }>({
    value: { catalog: [], installed: [], credentialsReady: false },
  });
  const [selection, setSelection] = useState<{ owner?: string; ids: string[]; paused: boolean }>({
    ids: [],
    paused: false,
  });
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const update = (e: Event) => {
      if (!(e as CustomEvent<string>).detail || (e as CustomEvent<string>).detail === userId)
        reload();
    };
    addEventListener(changeEvent, update);
    return () => removeEventListener(changeEvent, update);
  }, [userId, reload]);
  useEffect(() => {
    if (!userId || !supported) return;
    const abort = new AbortController();
    setLoading(true);
    setError('');
    void pluginAPI
      .directory(abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setData({ owner: userId, value });
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [userId, supported, creatorSupported, version]);
  const value =
    data.owner === userId ? data.value : { catalog: [], installed: [], credentialsReady: false };
  const selected =
    selection.owner === userId
      ? selection.ids.filter((id) => value.installed.some((p) => p.id === id && usablePlugin(p)))
      : [];
  const restore = useCallback(
    (ids: string[], paused: boolean) =>
      setSelection({ owner: userId, ids: ids.slice(0, 8), paused }),
    [userId],
  );
  return {
    ...value,
    supported,
    creatorSupported,
    loading,
    error,
    reload,
    selected,
    paused: selection.owner === userId && selection.paused,
    select: (ids: string[]) =>
      setSelection({ owner: userId, ids: [...new Set(ids)].slice(0, 8), paused: false }),
    restore,
    pause: (paused: boolean) =>
      setSelection({ owner: userId, ids: selection.owner === userId ? selection.ids : [], paused }),
  };
}
export type PluginsState = ReturnType<typeof usePlugins>;
