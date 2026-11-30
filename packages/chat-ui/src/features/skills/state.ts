import { useCallback, useEffect, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { SkillResource } from './SkillResources';
import type { SkillUse } from '../../shared/types';
export type SkillSummary = Awaited<ReturnType<typeof workspace.skills>>[number];
export type SkillDetails = Awaited<ReturnType<typeof workspace.skill>>;
export type SkillDraft = {
  name: string;
  slug: string;
  description: string;
  instructions: string;
  resources?: SkillResource[];
};
export type SkillTemplate = Awaited<ReturnType<typeof workspace.skillTemplates>>[number];
const event = 'chat:skills-changed';
type Change = { userId: string; id?: string; removed?: boolean };
export function skillChanged(change: Change) {
  window.dispatchEvent(new CustomEvent(event, { detail: change }));
}
export function useSkills(userId?: string) {
  const [automaticMode, setAutomaticMode] = useState<{ owner?: string; paused: boolean }>({
    paused: false,
  });
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<{
    owner?: string;
    items: SkillSummary[];
    loading: boolean;
    error: string;
  }>({ items: [], loading: false, error: '' });
  const [selection, setSelection] = useState<{ owner?: string; items: SkillUse[] }>({ items: [] });
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const select = useCallback(
    (items: SkillUse[]) =>
      setSelection({ owner: userId, items: items.filter((v) => !v.automatic).slice(0, 3) }),
    [userId],
  );
  useEffect(() => {
    const listener = (e: Event) => {
      const change = (e as CustomEvent<Change>).detail;
      if (change.userId !== userId) return;
      reload();
      if (change.removed)
        setSelection((previous) => ({
          ...previous,
          items: previous.items.filter((s) => s.id !== change.id),
        }));
    };
    window.addEventListener(event, listener);
    return () => window.removeEventListener(event, listener);
  }, [userId, reload]);
  useEffect(() => {
    const abort = new AbortController();
    setData((previous) => ({
      owner: userId,
      items: previous.owner === userId ? previous.items : [],
      loading: !!userId,
      error: '',
    }));
    if (userId)
      void workspace
        .skills(abort.signal)
        .then((items) => {
          if (!abort.signal.aborted) setData({ owner: userId, items, loading: false, error: '' });
        })
        .catch((e) => {
          if (!abort.signal.aborted)
            setData((previous) => ({ ...previous, loading: false, error: e.message }));
        });
    return () => abort.abort();
  }, [userId, version]);
  return {
    loading: !!userId && (data.owner !== userId || data.loading),
    error: data.owner === userId ? data.error : '',
    items: data.owner === userId ? data.items : [],
    selected:
      selection.owner === userId
        ? selection.items.map((used) => {
            const fresh =
              data.owner === userId ? data.items.find((item) => item.id === used.id) : undefined;
            return fresh
              ? { id: fresh.id, name: fresh.name, slug: fresh.slug, revision: fresh.revision }
              : used;
          })
        : [],
    automaticPaused: automaticMode.owner === userId && automaticMode.paused,
    setAutomaticPaused: (paused: boolean) => setAutomaticMode({ owner: userId, paused }),
    select,
    reload,
  };
}
export type SkillsState = ReturnType<typeof useSkills>;
