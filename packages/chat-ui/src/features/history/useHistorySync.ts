import { useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Conversation } from '../../shared/types';
import { workspace } from '../../shared/graphql/workspace';
import { subscribeHistory } from './events';

export function useHistorySync({
  userID,
  current,
  setCurrent,
  refreshChats,
  onDeleted,
}: {
  userID?: string;
  current: Conversation | null;
  setCurrent: Dispatch<SetStateAction<Conversation | null>>;
  refreshChats: () => Promise<void>;
  onDeleted: () => void;
}) {
  useEffect(() => {
    let sequence = 0;
    let controller: AbortController | null = null;
    const unsubscribe = subscribeHistory((change) => {
      if (change.userId !== userID) return;
      void refreshChats();
      if (!current || (change.scope === 'selected' && !change.ids?.includes(current.id))) return;
      const epoch = ++sequence;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      // Events invalidate metadata. Refetch instead of replaying actions whose
      // responses may arrive out of order across tabs.
      void workspace
        .conversationTitles([current.id], request.signal)
        .then((values) => {
          if (request.signal.aborted || epoch !== sequence) return;
          const fresh = values.find((value) => value.id === current.id);
          if (!fresh) {
            onDeleted();
            return;
          }
          setCurrent((previous) =>
            previous?.id === current.id
              ? {
                  ...previous,
                  archived: fresh.archived,
                  archivedAt: fresh.archivedAt,
                }
              : previous,
          );
        })
        .catch(() => {
          // Keep saved content visible during a temporary metadata refresh failure.
        });
    });
    return () => {
      ++sequence;
      controller?.abort();
      unsubscribe();
    };
  }, [userID, current, onDeleted, refreshChats, setCurrent]);
}
