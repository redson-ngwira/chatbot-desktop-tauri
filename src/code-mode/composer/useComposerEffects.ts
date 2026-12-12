import { useEffect, type RefObject } from 'react';
import type { ModelOption } from './composerLogic.ts';
import { getCoordinatorEffort, getDefaultAgentModel } from '../settings/page/preferences.ts';

export function defaultComposerModel(models: ModelOption[]): string {
  const available = models.filter((model) => !model.unavailable);
  const preferred = getDefaultAgentModel();
  const byId = available.find((model) => model.id === preferred)?.id;
  if (byId) return byId;
  // Coordinator effort (Settings > Models): prefer a matching
  // effort variant ("... High Fast", "Medium") for new composers.
  const effort = getCoordinatorEffort().trim().toLowerCase();
  if (effort) {
    const byEffort = available.find((model) =>
      (model.fact ?? '').toLowerCase().includes(effort)
      || (effort === 'low' && (model.fact ?? '').toLowerCase().includes('fast')));
    if (byEffort) return byEffort.id;
  }
  return available.find((model) => model.id === 'auto/best-free')?.id
    ?? available[0]?.id ?? '';
}

/**
 * Composer side effects: auto-grow the textarea with its content
 * (capped at 180px) and adopt the first async-catalog model once it
 * arrives (only while no model has been selected yet).
 */
export function useComposerEffects(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  text: string,
  modelId: string,
  models: ModelOption[],
  setModelId: (id: string) => void,
): void {
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`;
  }, [textareaRef, text]);

  useEffect(() => {
    if (modelId === '' && models.length) setModelId(defaultComposerModel(models));
  }, [modelId, models, setModelId]);
}
