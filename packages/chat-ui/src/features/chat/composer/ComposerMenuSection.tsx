import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

const query = '(max-width: 700px), (pointer: coarse)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export default function ComposerMenuSection({
  label,
  children,
  onOpenChange,
}: {
  label: ReactNode;
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const inline = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
  const [expanded, setExpanded] = useState(false);

  if (inline) {
    return (
      <>
        <Dropdown.Item
          className="workspace-menu-item"
          aria-expanded={expanded}
          onSelect={(event) => {
            event.preventDefault();
            setExpanded(!expanded);
            onOpenChange?.(!expanded);
          }}
        >
          {label}
          {expanded ? (
            <ChevronDown size={14} aria-hidden />
          ) : (
            <ChevronRight size={14} aria-hidden />
          )}
        </Dropdown.Item>
        {expanded && <Dropdown.Group className="composer-pick-inline">{children}</Dropdown.Group>}
      </>
    );
  }

  return (
    <Dropdown.Sub onOpenChange={onOpenChange}>
      <Dropdown.SubTrigger className="workspace-menu-item">
        {label}
        <ChevronRight size={14} aria-hidden />
      </Dropdown.SubTrigger>
      <Dropdown.Portal>
        <Dropdown.SubContent
          className="workspace-menu composer-pick-menu"
          sideOffset={6}
          collisionPadding={12}
        >
          {children}
        </Dropdown.SubContent>
      </Dropdown.Portal>
    </Dropdown.Sub>
  );
}
