import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import { libraryAPI } from '../../shared/graphql/library';
import { subscribeLibrary } from './events';
import type { Filters, Kind, LibraryFile, LibraryStats } from './types';
export function useLibrary(
  userId: string,
  initialKind: Kind = 'all',
  controlled?: { filters: Filters; onFilters: (filters: Filters) => void },
) {
  const [localFilters, setLocalFilters] = useState<Filters>({
    search: '',
    kind: initialKind,
    origin: 'all',
    sort: 'newest',
    starred: false,
  });
  const filters = controlled?.filters ?? localFilters;
  const latest = useRef({ controlled, filters });
  latest.current = { controlled, filters };
  const setFilters = useCallback((action: SetStateAction<Filters>) => {
    const next = typeof action === 'function' ? action(latest.current.filters) : action;
    if (JSON.stringify(next) === JSON.stringify(latest.current.filters)) return;
    if (latest.current.controlled) latest.current.controlled.onFilters(next);
    else setLocalFilters(next);
  }, []);
  const [query, setQuery] = useState(controlled?.filters.search || '');
  const externalSearch = controlled?.filters.search;
  useEffect(() => {
    if (externalSearch !== undefined) setQuery(externalSearch);
  }, [externalSearch]);
  const [data, setData] = useState<{
    key: string;
    items: LibraryFile[];
    hasMore: boolean;
    cursor: string;
  }>({ key: '', items: [], hasMore: false, cursor: '' });
  const [stats, setStats] = useState<LibraryStats>();
  const [statsError, setStatsError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [errorIsMore, setErrorIsMore] = useState(false);
  const [version, setVersion] = useState(0);
  const epoch = useRef(0);
  const more = useRef<AbortController | null>(null);
  const moreBusy = useRef(false);
  const key = JSON.stringify([userId, filters]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => subscribeLibrary(userId, reload), [userId, reload]);
  useEffect(() => {
    const timer = setTimeout(
      () =>
        setFilters((previous) =>
          previous.search === query ? previous : { ...previous, search: query },
        ),
      220,
    );
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const sequence = ++epoch.current;
    const controller = new AbortController();
    more.current?.abort();
    moreBusy.current = false;
    setLoadingMore(false);
    setLoading(true);
    setError('');
    setErrorIsMore(false);
    void libraryAPI
      .list({ ...filters, limit: 24, after: '' }, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted && sequence === epoch.current) setData({ key, ...value });
      })
      .catch((e) => {
        if (!controller.signal.aborted && sequence === epoch.current) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted && sequence === epoch.current) setLoading(false);
      });
    return () => {
      controller.abort();
      more.current?.abort();
    };
  }, [userId, key, version]);
  useEffect(() => {
    const abort = new AbortController();
    setStatsError('');
    setStats(undefined);
    void libraryAPI
      .stats(abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setStats(value);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setStatsError(e.message);
      });
    return () => abort.abort();
  }, [userId, version]);
  async function loadMore() {
    if (loading || moreBusy.current || data.key !== key || !data.hasMore) return;
    moreBusy.current = true;
    setLoadingMore(true);
    setError('');
    const sequence = epoch.current;
    const abort = new AbortController();
    more.current = abort;
    try {
      const value = await libraryAPI.list(
        { ...filters, limit: 24, after: data.cursor },
        abort.signal,
      );
      if (!abort.signal.aborted && sequence === epoch.current)
        setData((previous) => ({
          key,
          ...value,
          items: [
            ...previous.items,
            ...value.items.filter((v) => !previous.items.some((p) => p.id === v.id)),
          ],
        }));
    } catch (e) {
      if (!abort.signal.aborted && sequence === epoch.current) {
        setError((e as Error).message);
        setErrorIsMore(true);
      }
    } finally {
      if (sequence === epoch.current) {
        moreBusy.current = false;
        setLoadingMore(false);
      }
    }
  }
  return {
    items: data.key === key ? data.items : [],
    hasMore: data.key === key && data.hasMore,
    stats,
    statsError,
    filters,
    setFilters,
    query,
    setQuery,
    loading,
    loadingMore,
    error,
    reload,
    retry: errorIsMore ? () => void loadMore() : reload,
    loadMore,
  };
}
export type LibraryState = ReturnType<typeof useLibrary>;
