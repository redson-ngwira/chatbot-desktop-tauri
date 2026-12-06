import type { Attachment, Source } from '../../../shared/types';
import type { TopicCard, VideoCard, PlaceCard } from '../../../shared/lib/presentation';
export type DetailFile = Attachment & { id: string };
export type Detail =
  | { kind: 'document'; file: DetailFile; files?: DetailFile[] }
  | { kind: 'sources'; sources: Source[] }
  | { kind: 'source'; source: Source; related?: Source[] }
  | { kind: 'topic'; topic: TopicCard }
  | { kind: 'video'; video: VideoCard }
  | { kind: 'place'; place: PlaceCard };
let current: Detail | null = null;
let previous: HTMLElement | null = null;
const listeners = new Set<() => void>();
export function openDetail(detail: Detail) {
  if (!current) previous = document.activeElement as HTMLElement | null;
  current = detail;
  for (const listener of listeners) listener();
  window.dispatchEvent(new Event('chat:open-details'));
}
function clearDetail(restoreFocus: boolean) {
  current = null;
  for (const listener of listeners) listener();
  const target = previous;
  previous = null;
  if (restoreFocus)
    requestAnimationFrame(() => {
      if (target?.isConnected) target.focus();
    });
}
export const detailStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  snapshot: () => current,
  serverSnapshot: () => null,
};

export function closeDetail() {
  clearDetail(true);
}
export function dismissDetail() {
  clearDetail(false);
}
