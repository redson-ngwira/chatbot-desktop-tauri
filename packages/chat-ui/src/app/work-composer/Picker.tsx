import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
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
  const id = useId();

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
        <div className="work-picker-panel" id={id} role="group" aria-label={label}>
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
