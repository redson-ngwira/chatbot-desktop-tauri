import { useCallback, useEffect, useState } from 'react';
import { libraryAPI } from '../../shared/graphql/library';
import { hasServerFeature } from '../../shared/lib/client';
import { libraryChanged, subscribeLibrary } from './events';
export type LibraryFolder = Awaited<ReturnType<typeof libraryAPI.folders>>[number];
export function useLibraryFolders(userId: string) {
  const enabled = hasServerFeature('library-folders');
  const [items, setItems] = useState<LibraryFolder[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => subscribeLibrary(userId, reload), [userId, reload]);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    setLoading(true);
    setError('');
    void libraryAPI
      .folders(abort.signal)
      .then((v) => {
        if (!abort.signal.aborted) setItems(v);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [enabled, userId, version]);
  return { enabled, items, loading, error, reload, changed: () => libraryChanged(userId) };
}
