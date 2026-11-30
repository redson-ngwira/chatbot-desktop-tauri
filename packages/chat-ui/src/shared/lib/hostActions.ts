export type HostAction =
  | 'new-chat'
  | 'temporary-chat'
  | 'find'
  | 'toggle-sidebar'
  | 'settings'
  | 'previous-chat'
  | 'next-chat'
  | 'back'
  | 'forward';

const EVENT = 'redchats:host-action';

export function dispatchHostAction(action: HostAction): void {
  window.dispatchEvent(new CustomEvent<HostAction>(EVENT, { detail: action }));
}

export function subscribeHostActions(listener: (action: HostAction) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<HostAction>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
