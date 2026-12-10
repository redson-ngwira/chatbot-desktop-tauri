// Browser pane popover-menu state (extracted from BrowserPane.tsx for
// the size ratchet): which menu is open, the three anchor refs, the
// outside-click/Escape closer, and the toggle. Pane behaviour is
// unchanged; this hook only owns the menu bookkeeping.
import { useEffect, useRef, useState } from 'react';

export type BrowserMenu = 'overflow' | 'device' | 'fit';

export function useBrowserMenus() {
  const [openMenu, setOpenMenu] = useState<BrowserMenu | null>(null);
  const overflowRef = useRef<HTMLDivElement>(null);
  const deviceRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openMenu) return;
    const refs = { overflow: overflowRef, device: deviceRef, fit: fitRef };
    const onDown = (e: MouseEvent) => { if (!refs[openMenu].current?.contains(e.target as Node)) setOpenMenu(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenMenu(null); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [openMenu]);

  const toggleMenu = (menu: BrowserMenu) =>
    setOpenMenu((cur) => (cur === menu ? null : menu));
  const closeMenus = () => setOpenMenu(null);

  return { openMenu, setOpenMenu, overflowRef, deviceRef, fitRef, toggleMenu, closeMenus };
}
