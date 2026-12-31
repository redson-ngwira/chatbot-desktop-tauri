import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { Conversation } from '../../shared/types';
import { workspace } from '../../shared/graphql/workspace';
import { mergeTitle } from './titleUpdates';

export function useConversationTitles(
  userID: string | undefined,
  chats: Conversation[],
  current: Conversation | null,
  responseCompleted: boolean,
  setChats: Dispatch<SetStateAction<Conversation[]>>,
  setCurrent: Dispatch<SetStateAction<Conversation | null>>,
) {
  const waiting = responseCompleted && current?.titleStatus === 'waiting' ? current.id : undefined;
  const ids = [
    ...new Set(
      [...chats, ...(current ? [current] : [])]
        .filter((chat) => chat.titleStatus === 'queued')
        .map((chat) => chat.id),
    ),
  ]
    .sort()
    .join(',');
  useEffect(() => {
    if (!userID || (!ids && !waiting)) return;
    const controller = new AbortController();
    let live = true;
    let inFlight = false;
    const waitingUntil = Date.now() + 20_000;
    const refresh = async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        const values: Conversation[] = [];
        const pending = ids ? ids.split(',') : [];
        if (waiting && Date.now() < waitingUntil && !pending.includes(waiting))
          pending.push(waiting);
        if (!pending.length) {
          clearInterval(timer);
          return;
        }
        for (let i = 0; i < pending.length; i += 64)
          values.push(
            ...(await workspace.conversationTitles(pending.slice(i, i + 64), controller.signal)),
          );
        if (!live) return;
        const byID = new Map(values.map((chat) => [chat.id, chat]));
        setChats(previous => {
          const next = previous.map(chat => mergeTitle(chat, byID.get(chat.id)));
          return next.some((item, index) => item !== previous[index]) ? next : previous;
        });
        setCurrent((previous) =>
          previous ? mergeTitle(previous, byID.get(previous.id)) : previous,
        );
      } catch {
        /* Keep the saved fallback; a background metadata refresh must not interrupt chat. */
      } finally {
        inFlight = false;
      }
    };
    const timer = setInterval(() => void refresh(), 2000);
    void refresh();
    const visible = () => {
      void refresh();
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [userID, ids, waiting, setChats, setCurrent]);
}
