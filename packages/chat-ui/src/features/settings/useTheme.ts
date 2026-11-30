import { useEffect, useState } from 'react';
import type { Theme } from './types';

function storedTheme(): Theme {
  try {
    const t = localStorage.getItem('chat-theme');
    if (t === 'light' || t === 'dark' || t === 'system') return t;
  } catch {
    /* preferences are optional */
  }
  return 'light';
}
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(storedTheme);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      const resolved = document.documentElement.dataset.theme;
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
        meta.content = resolved === 'dark' ? '#19171c' : '#ffffff';
      }
    };
    apply();
    media.addEventListener('change', apply);
    try {
      localStorage.setItem('chat-theme', theme);
    } catch {
      /* optional */
    }
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  return { theme, setTheme };
}
