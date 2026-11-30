import { useCallback, useEffect, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
export type ProjectSummary = Awaited<ReturnType<typeof workspace.projects>>[number];
export type ProjectDetails = Awaited<ReturnType<typeof workspace.project>>;
export type ProjectChange = {
  userId: string;
  projectId?: string;
  conversationId?: string;
  deleted?: boolean;
};
const event = 'chat:projects-changed';
export function projectChanged(change: ProjectChange) {
  window.dispatchEvent(new CustomEvent(event, { detail: change }));
}
export function subscribeProjects(fn: (change: ProjectChange) => void) {
  const listener = (e: Event) => fn((e as CustomEvent<ProjectChange>).detail);
  window.addEventListener(event, listener);
  return () => window.removeEventListener(event, listener);
}
export function useProjects(userId?: string) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    owner?: string;
    items: ProjectSummary[];
    loading: boolean;
    error: string;
  }>({ items: [], loading: false, error: '' });
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(
    () =>
      subscribeProjects((change) => {
        if (change.userId === userId) reload();
      }),
    [userId, reload],
  );
  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({
      owner: userId,
      items: previous.owner === userId ? previous.items : [],
      loading: !!userId,
      error: '',
    }));
    if (userId)
      void workspace
        .projects(controller.signal)
        .then((items) => {
          if (!controller.signal.aborted)
            setState({ owner: userId, items, loading: false, error: '' });
        })
        .catch((e) => {
          if (!controller.signal.aborted)
            setState((previous) => ({ ...previous, loading: false, error: e.message }));
        });
    return () => controller.abort();
  }, [userId, version]);
  return { ...state, items: state.owner === userId ? state.items : [], reload };
}
export type ProjectsState = ReturnType<typeof useProjects>;
