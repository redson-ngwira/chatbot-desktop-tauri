import { useCallback, useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { Conversation } from '../../shared/types';

export function useConversationList(userID: string | undefined, notify: (message: string) => void) {
  const [chats, setChats] = useState<Conversation[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const listEpoch = useRef(0);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const queryRef = useRef(query);
  queryRef.current = query;
  const refreshChats = useCallback(async () => {
    const epoch = ++listEpoch.current;
    try {
      const list = await workspace.conversations(queryRef.current);
      if (epoch !== listEpoch.current) return;
      setChats(list);
      setHasMore(list.length === 50);
    } catch (e) {
      notify((e as Error).message);
    }
  }, [notify]);
  useEffect(() => {
    if (!userID) return;
    const epoch = ++listEpoch.current;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        setSearching(true);
        workspace
          .conversations(query, 50, 0, controller.signal)
          .then((list) => {
            if (epoch === listEpoch.current) {
              setChats(list);
              setHasMore(list.length === 50);
            }
          })
          .catch((e) => {
            if (e.name !== 'AbortError') notify(e.message);
          })
          .finally(() => {
            if (!controller.signal.aborted) setSearching(false);
          });
      },
      query ? 220 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, userID, notify]);
  async function loadMore() {
    if (loadingMore || !hasMore) return;
    const epoch = listEpoch.current;
    setLoadingMore(true);
    try {
      const page = await workspace.conversations(query, 50, chats.length);
      if (epoch === listEpoch.current) {
        setChats((list) => [
          ...list,
          ...page.filter((c) => !list.some((existing) => existing.id === c.id)),
        ]);
        setHasMore(page.length === 50);
      }
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }
  function clear() {
    ++listEpoch.current;
    setChats([]);
    setHasMore(false);
    setQuery('');
  }
  return {
    chats,
    setChats,
    hasMore,
    loadingMore,
    searching,
    query,
    setQuery,
    refreshChats,
    loadMore,
    clear,
  };
}
