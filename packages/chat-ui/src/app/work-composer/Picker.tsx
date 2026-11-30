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
    if (!open || disabled) return;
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
      onKeyDown={(event) => {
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
