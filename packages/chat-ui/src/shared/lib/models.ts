import type { Session } from '../types';
import { readModelPreferences } from './modelPreferences';

export function defaultModel(session: Session | null, accountDefault = ''): string {
  for (const selected of [readModelPreferences(session?.user?.id).selected, accountDefault]) {
    if (
      selected &&
      session?.models.includes(selected) &&
      session.modelCatalog?.find((entry) => entry.id === selected)?.configured !== false
    )
      return selected;
  }
  return (
    session?.models.find(
      (id) => session.modelCatalog?.find((model) => model.id === id)?.configured !== false,
    ) ?? ''
  );
}
