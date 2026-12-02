import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronRight, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import './composer-picker.css';

export default function ComposerSearchMenu({
  label,
  icon,
  children,
  footer,
}: {
  label: string;
  icon: ReactNode;
  children: (query: string) => ReactNode;
  footer: ReactNode;
}) {
  const [query, setQuery] = useState('');
  return (
    <Dropdown.Sub
      onOpenChange={(open) => {
        if (!open) setQuery('');
      }}
    >
      <Dropdown.SubTrigger className="workspace-menu-item">
        {icon} {label}
        <ChevronRight size={14} className="composer-menu-check" aria-hidden />
      </Dropdown.SubTrigger>
      <Dropdown.Portal>
        <Dropdown.SubContent
          className="workspace-menu composer-pick-menu"
          sideOffset={6}
          collisionPadding={12}
        >
          <label className="composer-pick-search">
            <Search size={15} aria-hidden />
            <input
              type="search"
              placeholder={`Search ${label.toLowerCase()}`}
              aria-label={`Search ${label.toLowerCase()}`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' || event.key === 'Tab') return;
                event.stopPropagation();
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  event.currentTarget
                    .closest('[role="menu"]')
                    ?.querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])')
                    ?.focus();
                }
              }}
            />
          </label>
          <div className="composer-pick-list">{children(query.trim().toLocaleLowerCase())}</div>
          <Dropdown.Separator className="workspace-menu-separator" />
          {footer}
        </Dropdown.SubContent>
      </Dropdown.Portal>
    </Dropdown.Sub>
  );
}
