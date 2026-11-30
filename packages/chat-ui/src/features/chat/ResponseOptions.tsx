import { useRef, useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { GitBranch, Info, MoreHorizontal } from 'lucide-react';
import type { Message } from '../../shared/types';
import Modal from '../../shared/ui/Modal';
import { ResponseFacts } from './ResponseDetails';

export default function ResponseOptions({
  message,
  onFork,
  busy,
}: {
  message: Message;
  onFork?: () => void;
  busy: boolean;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const openInfoAfterMenu = useRef(false);
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          className="icon-button"
          aria-label="Response options"
          title="Response options"
        >
          <MoreHorizontal size={17} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            className="workspace-menu"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onCloseAutoFocus={() => {
              if (!openInfoAfterMenu.current) return;
              openInfoAfterMenu.current = false;
              setInfoOpen(true);
            }}
          >
            {onFork && (
              <Menu.Item className="workspace-menu-item" disabled={busy} onSelect={onFork}>
                <GitBranch size={15} />
                Continue in a new chat
              </Menu.Item>
            )}
            <Menu.Item
              className="workspace-menu-item"
              onSelect={() => {
                openInfoAfterMenu.current = true;
              }}
            >
              <Info size={15} />
              Response details
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {infoOpen && (
        <Modal title="Response details" onClose={() => setInfoOpen(false)}>
          <ResponseFacts message={message} />
        </Modal>
      )}
    </>
  );
}
