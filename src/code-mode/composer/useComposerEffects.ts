import { useEffect, type RefObject } from 'react';
import type { ModelOption } from './composerLogic.ts';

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
    if (modelId === '' && models[0]) setModelId(models[0].id);
  }, [modelId, models, setModelId]);
}
