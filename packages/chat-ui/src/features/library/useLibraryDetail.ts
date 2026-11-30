import { useEffect, useRef, useState } from 'react';
import { libraryAPI } from '../../shared/graphql/library';
import type { LibraryDetails } from './types';
export function useLibraryDetail(id: string) {
  const [data, setData] = useState<LibraryDetails>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextOffset = useRef(0);
  const more = useRef<AbortController | null>(null);
  const moreBusy = useRef(false);
  const epoch = useRef(0);
  useEffect(() => {
    const sequence = ++epoch.current;
    const abort = new AbortController();
    more.current?.abort();
    moreBusy.current = false;
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setData(undefined);
    void libraryAPI
      .file(id, 0, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted && sequence === epoch.current) {
          setData(value);
          nextOffset.current = value.sources.length;
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted && sequence === epoch.current) setError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted && sequence === epoch.current) setLoading(false);
      });
    return () => {
      abort.abort();
      more.current?.abort();
    };
  }, [id, version]);
  async function loadMore() {
    if (!data?.hasMoreSources || loading || moreBusy.current) return;
    const sequence = epoch.current;
    const abort = new AbortController();
    more.current = abort;
    moreBusy.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const value = await libraryAPI.file(id, nextOffset.current, abort.signal);
      if (!abort.signal.aborted && sequence === epoch.current) {
        nextOffset.current += value.sources.length;
        setData((previous) =>
          previous
            ? {
                ...previous,
                hasMoreSources: value.hasMoreSources,
                sources: [
                  ...previous.sources,
                  ...value.sources.filter(
                    (v) =>
                      !previous.sources.some(
                        (p) => p.messageId === v.messageId && p.versionId === v.versionId,
                      ),
                  ),
                ],
              }
            : previous,
        );
      }
    } catch (e) {
      if (!abort.signal.aborted && sequence === epoch.current) setError((e as Error).message);
    } finally {
      if (sequence === epoch.current) {
        moreBusy.current = false;
        setLoadingMore(false);
      }
    }
  }
  return {
    data,
    setData,
    error,
    loading,
    loadingMore,
    loadMore,
    reload: () => setVersion((v) => v + 1),
  };
}
