const event = 'chat:library-changed';
export function libraryChanged(userId: string) {
  window.dispatchEvent(new CustomEvent(event, { detail: { userId } }));
}
export function subscribeLibrary(userId: string, fn: () => void) {
  const listener = (e: Event) => {
    if ((e as CustomEvent<{ userId: string }>).detail.userId === userId) fn();
  };
  window.addEventListener(event, listener);
  return () => window.removeEventListener(event, listener);
}
