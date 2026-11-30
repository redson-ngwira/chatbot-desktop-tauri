import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
export type MenuPage = 'main' | 'account' | 'help';

export function useAccountMenu() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<MenuPage>('main');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const parentItem = useRef<string | null>(null);
  const typeahead = useRef({ text: '', at: 0 });
  const close = useCallback((restore = false) => {
    setOpen(false);
    setPage('main');
    if (restore) trigger.current?.focus();
  }, []);
  const show = useCallback(() => {
    setPage('main');
    setOpen(true);
  }, []);
  function enter(next: MenuPage) {
    parentItem.current = (document.activeElement as HTMLElement | null)?.dataset.menuItem ?? null;
    setPage(next);
  }
  function back() {
    setPage('main');
  }
  useEffect(() => {
    if (!open) return;
    const restoreItem = page === 'main' ? parentItem.current : null;
    const items = [
      ...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        []),
    ];
    const item = items.find((value) => value.dataset.menuItem === restoreItem) ?? items[0];
    item?.focus();
    if (page === 'main') parentItem.current = null;
    typeahead.current = { text: '', at: 0 };
  }, [open, page]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open, close]);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const items = [
      ...(panel.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        []),
    ];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape' || (event.key === 'ArrowLeft' && page !== 'main')) {
      event.preventDefault();
      event.stopPropagation();
      if (page !== 'main') back();
      else close(true);
      return;
    }
    if (event.key === 'Tab') {
      close(true);
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'ArrowRight') {
      const submenu = items[index]?.dataset.submenu as MenuPage | undefined;
      if (submenu) {
        event.preventDefault();
        enter(submenu);
      }
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key !== ' '
    ) {
      const now = Date.now();
      const previous = now - typeahead.current.at < 700 ? typeahead.current.text : '';
      let text = previous + event.key.toLocaleLowerCase();
      if ([...text].every((value) => value === text[0])) text = text[0];
      typeahead.current = { text, at: now };
      const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
      ordered
        .find((item) => item.textContent?.trim().toLocaleLowerCase().startsWith(text))
        ?.focus();
    }
  }
  return { open, page, container, trigger, panel, close, show, enter, back, onKeyDown };
}
