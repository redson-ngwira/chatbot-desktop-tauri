import { useEffect } from 'react';

const prefix = '#redchats-search=';

export function useBrowserSearchDraft(setDraft: (value: string) => void) {
  useEffect(() => {
    if (location.pathname !== '/' || !location.hash.startsWith(prefix)) return;
    let query = '';
    try {
      query = decodeURIComponent(location.hash.slice(prefix.length)).replace(/\0/g, '').trim();
    } catch {
      // Invalid incoming URLs leave the composer empty.
    }
    history.replaceState(history.state, '', location.pathname + location.search);
    if (query) setDraft(`Search the web for: ${query.slice(0, 4000)}`);
  }, [setDraft]);
}
