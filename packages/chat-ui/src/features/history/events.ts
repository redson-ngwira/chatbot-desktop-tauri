import type { HistoryChange } from './types';
const eventName = 'chat:history-changed';
let channel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    channel = new BroadcastChannel('chat-history');
  } catch {
    // Local events still work when the browser restricts cross-tab messaging.
  }
}
function isChange(value: unknown): value is HistoryChange {
  if (!value || typeof value !== 'object') return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.userId === 'string' &&
    typeof input.affected === 'number' &&
    ['archive', 'restore', 'delete'].includes(String(input.action)) &&
    ['selected', 'active', 'archived', 'all'].includes(String(input.scope)) &&
    (input.ids === undefined ||
      (Array.isArray(input.ids) &&
        input.ids.length <= 100 &&
        input.ids.every((id) => typeof id === 'string')))
  );
}
if (channel)
  channel.onmessage = (event) => {
    if (isChange(event.data))
      window.dispatchEvent(new CustomEvent(eventName, { detail: event.data }));
  };
export function publishHistoryChange(change: HistoryChange) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: change }));
  try {
    channel?.postMessage(change);
  } catch {
    // A completed server mutation must not appear to fail because broadcasting failed.
  }
}
export function subscribeHistory(listener: (change: HistoryChange) => void) {
  const handler = (event: Event) => {
    const value = (event as CustomEvent).detail;
    if (isChange(value)) listener(value);
  };
  window.addEventListener(eventName, handler);
  return () => window.removeEventListener(eventName, handler);
}
