import { useEffect, useRef, useState } from 'react';
import { subscribeHistory } from '../history/events';
import { workspace } from '../../shared/graphql/workspace';
export type SearchPage = Awaited<ReturnType<typeof workspace.searchConversations>>;
export type SearchHit = SearchPage['results'][number];

export function useConversationSearch(text: string, pinned: boolean, scope = 'all') {
  const query = text.trim();
  const cacheKey = JSON.stringify([query, pinned, scope]);
  const [page, setPage] = useState<SearchPage>({ results: [], hasMore: false });
  const [shownKey, setShownKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const cache = useRef(new Map<string, SearchPage>());
  const epoch = useRef(0);
  const more = useRef<AbortController | null>(null);
  const moreBusy = useRef(false);
  const nextOffset = useRef(0);
  useEffect(
    () =>
      subscribeHistory(() => {
        cache.current.clear();
        setAttempt((value) => value + 1);
      }),
    [],
  );
  useEffect(() => {
    const sequence = ++epoch.current;
    const controller = new AbortController();
    more.current?.abort();
    moreBusy.current = false;
    nextOffset.current = 0;
    setLoading(true);
    setShownKey(cacheKey);
    setLoadingMore(false);
    setError('');
    const cached = cache.current.get(cacheKey);
    if (cached) {
      setPage(cached);
      nextOffset.current = cached.results.length;
      setLoading(false);
      return () => {
        controller.abort();
        more.current?.abort();
        ++epoch.current;
      };
    }
    setPage({ results: [], hasMore: false });
    const timer = setTimeout(
      () => {
        workspace
          .searchConversations(query, pinned, 0, controller.signal, scope)
          .then((value) => {
            if (sequence === epoch.current) {
              nextOffset.current = value.results.length;
              const first = { ...value, hasMore: value.hasMore && value.results.length > 0 };
              setPage(first);
              if (cache.current.size >= 30)
                cache.current.delete(cache.current.keys().next().value!);
              cache.current.set(cacheKey, first);
            }
          })
          .catch((e) => {
            if (!controller.signal.aborted && sequence === epoch.current) setError(e.message);
          })
          .finally(() => {
            if (sequence === epoch.current && !controller.signal.aborted) setLoading(false);
          });
      },
      query ? 140 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
      more.current?.abort();
      ++epoch.current;
    };
  }, [cacheKey, query, pinned, scope, attempt]);
  async function loadMore() {
    if (moreBusy.current || loading || shownKey !== cacheKey || !page.hasMore) return;
    const sequence = epoch.current;
    const controller = new AbortController();
    more.current = controller;
    moreBusy.current = true;
    setLoadingMore(true);
    setError('');
    try {
      const next = await workspace.searchConversations(
        query,
        pinned,
        nextOffset.current,
        controller.signal,
        scope,
      );
      if (sequence === epoch.current) {
        nextOffset.current += next.results.length;
        setPage((previous) => ({
          hasMore: next.hasMore && next.results.length > 0,
          results: [
            ...previous.results,
            ...next.results.filter(
              (hit) =>
                !previous.results.some((item) => item.conversation.id === hit.conversation.id),
            ),
          ],
        }));
      }
    } catch (e) {
      if (sequence === epoch.current && !controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (sequence === epoch.current) {
        moreBusy.current = false;
        setLoadingMore(false);
      }
    }
  }
  return {
    results: shownKey === cacheKey ? page.results : [],
    hasMore: shownKey === cacheKey && page.hasMore,
    loading: shownKey !== cacheKey || loading,
    loadingMore,
    error: shownKey === cacheKey ? error : '',
    loadMore,
    retry: () => {
      cache.current.clear();
      setAttempt((value) => value + 1);
    },
  };
}
