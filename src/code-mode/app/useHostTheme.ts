import { useEffect, useState } from 'react';

function readDocumentTheme(): string {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/**
 * Mirror the host theme: chat-ui's useTheme writes
 * documentElement[data-theme]; observe it like the previous shell did.
 */
export function useHostTheme(): string {
  const [theme, setTheme] = useState(readDocumentTheme);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = (): void => setTheme(readDocumentTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
