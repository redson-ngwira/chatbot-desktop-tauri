import type { Conversation } from '../../shared/types';

export function mergeTitle(current: Conversation, fresh?: Conversation): Conversation {
  if (!fresh || (fresh.titleRevision ?? 0) < (current.titleRevision ?? 0)) return current;
  if (fresh.title === current.title && fresh.titleStatus === current.titleStatus &&
      fresh.titleRevision === current.titleRevision) return current;
  return {
    ...current,
    title: fresh.title,
    titleStatus: fresh.titleStatus,
    titleRevision: fresh.titleRevision,
  };
}
