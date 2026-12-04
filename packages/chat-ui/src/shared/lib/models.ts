import type { Session } from '../types';

const preferredDefault = 'nvidia-nemotron-super-vl';

export function defaultModel(session: Session | null, accountDefault = ''): string {
  if (!session) return '';
  const available = (id: string) =>
    session.modelCatalog?.find((entry) => entry.id === id)?.configured !== false;
  for (const id of [accountDefault, preferredDefault]) {
    if (id && session.models.includes(id) && available(id)) return id;
  }
  return (
    session.models.find(available) ?? ''
  );
}
