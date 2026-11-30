const EVENT = 'redchats:transport-error';

export function notifyTransportError(message: string): void {
  console.error('[Redchats transport]', message);
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
}

export function subscribeTransportErrors(listener: (message: string) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<string>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
