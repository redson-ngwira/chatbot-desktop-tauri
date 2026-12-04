import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

export const navigationDrawerQuery = '(max-width: 760px)';
function subscribe(update: () => void) {
  const media = window.matchMedia(navigationDrawerQuery);
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}
const narrowSnapshot = () => window.matchMedia(navigationDrawerQuery).matches;
const serverSnapshot = () => false;

export default function ResponsiveNavigation({
  open,
  dialogOpen,
  onOpenChange,
  children,
}: {
  open: boolean;
  dialogOpen: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const narrow = useSyncExternalStore(subscribe, narrowSnapshot, serverSnapshot);
  useEffect(() => {
    if (dialogOpen && open) onOpenChange(false);
  }, [dialogOpen, open, onOpenChange]);
  if (!narrow) return children;
  return (
    <Dialog.Root open={open && !dialogOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="navigation-overlay" />
        <Dialog.Content
          className="navigation-drawer"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!dialogOpen)
              document
                .querySelector<HTMLButtonElement>('.app > main:not([hidden]) .sidebar-open-button')
                ?.focus();
          }}
        >
          <Dialog.Title className="sr-only">Chat navigation</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
