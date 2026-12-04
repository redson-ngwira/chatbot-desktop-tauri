import type { Session } from '../types';

export function defaultModel(session: Session | null, accountDefault = ''): string {
  if (accountDefault && session?.models.includes(accountDefault) &&
      session.modelCatalog?.find((entry) => entry.id === accountDefault)?.configured !== false)
    return accountDefault;
  return (
    session?.models.find(
      (id) => session.modelCatalog?.find((model) => model.id === id)?.configured !== false,
    ) ?? ''
  );
}
