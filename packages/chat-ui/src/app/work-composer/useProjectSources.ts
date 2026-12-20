import { useEffect, useState } from 'react';
import { subscribeProjects, type ProjectDetails } from '../../features/projects/state';
import { workspace } from '../../shared/graphql/workspace';

export type ProjectSelection = {
  projectId: string;
  fileIds: string[];
  includeInstructions: boolean;
};

type Snapshot = {
  key: string;
  version: number;
  project?: ProjectDetails;
  initial?: ProjectSelection;
};

export function useProjectSources(
  owner: string | undefined,
  projectId: string,
  active: boolean,
  choice: ProjectSelection | undefined,
  change: (value: ProjectSelection | undefined) => void,
) {
  const [version, setVersion] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const key = active && owner && projectId ? JSON.stringify([owner, projectId]) : '';
  const reload = () => setVersion((n) => n + 1);

  useEffect(() => {
    if (!key) {
      setSnapshot(undefined);
      return;
    }
    const controller = new AbortController();
    const unsubscribe = subscribeProjects((event) => {
      if (event.userId === owner && (!event.projectId || event.projectId === projectId)) {
        setVersion((n) => n + 1);
      }
    });
    workspace
      .project(projectId, controller.signal)
      .then((project) => {
        if (controller.signal.aborted) return;
        if (!project || project.id !== projectId) throw new Error('Project unavailable');
        // Reloading metadata must never opt a draft into newly linked sources.
        setSnapshot((previous) => ({
          key,
          version,
          project,
          initial: (previous?.key === key && previous.initial) || {
            projectId,
            fileIds: project.files.map((file) => file.id),
            includeInstructions: !!project.instructions.trim(),
          },
        }));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSnapshot((previous) => ({
            key,
            version,
            initial: previous?.key === key ? previous.initial : undefined,
          }));
      });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [key, owner, projectId, version]);

  const current =
    key && snapshot?.key === key && snapshot.version === version ? snapshot : undefined;
  const project = current?.project;
  const moved = !!choice && choice.projectId !== projectId;
  const selection = moved ? undefined : (choice ?? current?.initial);
  const missing =
    project && selection
      ? selection.fileIds.filter((id) => !project.files.some((file) => file.id === id))
      : [];
  const lostInstructions = !!(
    project &&
    selection?.includeInstructions &&
    !project.instructions.trim()
  );
  const blocked =
    active &&
    (moved || (!!projectId && (!project || !selection || !!missing.length || lostInstructions)));
  return {
    projectId,
    project,
    moved,
    selection,
    missing,
    lostInstructions,
    blocked,
    reload,
    failed: !!current && !project,
    change,
  };
}

export type ProjectSourcesState = ReturnType<typeof useProjectSources>;
