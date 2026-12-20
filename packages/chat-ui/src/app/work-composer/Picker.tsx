import { useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

export default function WorkPicker({
  label,
  icon,
  disabled,
  placeholder,
  children,
}: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  placeholder?: string;
  children: (query: string, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || disabled) return;
    const position = () => {
      const menu = panel.current;
      const anchor = menu?.offsetParent;
      if (!menu || !anchor) return;
      const bounds = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const above = bounds.top - top - 18;
      const below = bottom - bounds.bottom - 18;
      const preferBelow = !!menu.closest('.empty-main');
      const needed = Math.min(menu.scrollHeight + 2, 420);
      const down = preferBelow
        ? below >= needed || below >= above
        : above < needed && below > above;
      menu.style.top = down ? 'calc(100% + 6px)' : 'auto';
      menu.style.bottom = down ? 'auto' : 'calc(100% + 6px)';
      menu.style.maxHeight = Math.max(0, Math.min(420, down ? below : above)) + 'px';
      menu.style.transform = '';
      const rect = menu.getBoundingClientRect();
      const shift = Math.max(12 - rect.left, Math.min(0, window.innerWidth - 12 - rect.right));
      if (shift) menu.style.transform = 'translateX(' + shift + 'px)';
    };
    position();
    const observer = new ResizeObserver(position);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener('resize', position);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
    };
  }, [open, disabled]);

  function close(restoreFocus = false) {
    setOpen(false);
    setQuery('');
    if (restoreFocus) button.current?.focus();
  }

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery('');
      return;
    }
    if (!open) return;
    search.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, disabled]);

  return (
    <div
      className="work-picker"
      ref={root}
      onBlur={(event) => {
        if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (open && event.target === search.current && event.key === 'Enter') {
          event.preventDefault();
          return;
        }
        if (open && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
          const options = Array.from(
            root.current?.querySelectorAll<HTMLButtonElement>(
              '.work-picker-panel button:not(:disabled)',
            ) ?? [],
          );
          if (!options.length) return;
          event.preventDefault();
          const at = options.findIndex((option) => option === document.activeElement);
          const next = event.key === 'ArrowDown' ? at + 1 : at < 0 ? options.length - 1 : at - 1;
          if (next < 0 || next >= options.length) search.current?.focus();
          else options[next].focus();
          return;
        }
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <button
        ref={button}
        className="work-picker-trigger"
        type="button"
        title={label}
        aria-expanded={open && !disabled}
        aria-controls={id}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {icon}
        <span>{label}</span>
      </button>
      {open && !disabled && (
        <div ref={panel} className="work-picker-panel" id={id} role="group" aria-label={label}>
          {placeholder && (
            <label className="work-picker-search">
              <Search size={14} aria-hidden />
              <input
                type="search"
                ref={search}
                placeholder={placeholder}
                aria-label={placeholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
          {children(query, () => close(true))}
        </div>
      )}
    </div>
  );
}
