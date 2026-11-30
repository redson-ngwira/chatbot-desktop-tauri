import { useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Conversation } from '../../shared/types';
import { workspace } from '../../shared/graphql/workspace';
import { subscribeProjects } from './state';
export function useProjectSync({
  userId,
  current,
  setCurrent,
  projectId,
  setProjectId,
  refreshChats,
}: {
  userId?: string;
  current: Conversation | null;
  setCurrent: Dispatch<SetStateAction<Conversation | null>>;
  projectId: string;
  setProjectId: (id: string) => void;
  refreshChats: () => Promise<void>;
}) {
  useEffect(() => {
    let sequence = 0;
    let controller: AbortController | null = null;
    const unsubscribe = subscribeProjects((change) => {
      if (change.userId !== userId) return;
      void refreshChats();
      if (change.deleted && change.projectId === projectId && !current) setProjectId('');
      if (!current || (!change.deleted && change.conversationId !== current.id)) return;
      const epoch = ++sequence;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      void workspace
        .conversationTitles([current.id], request.signal)
        .then((values) => {
          if (request.signal.aborted || epoch !== sequence) return;
          const fresh = values.find((c) => c.id === current.id);
          if (!fresh) return;
          setCurrent((previous) =>
            previous?.id === current.id ? { ...previous, projectId: fresh.projectId } : previous,
          );
          setProjectId(fresh.projectId ?? '');
        })
        .catch(() => {});
    });
    return () => {
      ++sequence;
      controller?.abort();
      unsubscribe();
    };
  }, [userId, current, setCurrent, projectId, setProjectId, refreshChats]);
}
