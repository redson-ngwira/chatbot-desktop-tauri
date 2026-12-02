import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import ComposerMenuSection from './ComposerMenuSection';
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
    <ComposerMenuSection
      label={
        <>
          {icon}
          <span className="composer-pick-name">{label}</span>
        </>
      }
      onOpenChange={(open) => {
        if (!open) setQuery('');
      }}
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
                .closest('.composer-pick-inline, [role="menu"]')
                ?.querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])')
                ?.focus();
            }
          }}
        />
      </label>
      <div className="composer-pick-list">{children(query.trim().toLocaleLowerCase())}</div>
      <Dropdown.Separator className="workspace-menu-separator" />
      {footer}
    </ComposerMenuSection>
  );
}
