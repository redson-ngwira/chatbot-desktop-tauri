import * as Menu from '@radix-ui/react-dropdown-menu';
import { Archive, FolderInput, PenLine, Pin, Trash2 } from 'lucide-react';
import type { Conversation } from '../../shared/types';

export interface ConversationActionHandlers {
  onPin: (chat: Conversation) => void;
  onArchive: (chat: Conversation) => void;
  onMove: (chat: Conversation) => void;
  onRename: (chat: Conversation) => void;
  onDelete: (chat: Conversation) => void;
}

export default function ConversationActionItems({
  chat,
  busy,
  actions,
}: {
  chat: Conversation;
  busy: boolean;
  actions: ConversationActionHandlers;
}) {
  return (
    <Menu.Group>
      <Menu.Item
        className="workspace-menu-item"
        disabled={busy}
        onSelect={() => actions.onRename(chat)}
      >
        <PenLine size={16} />
        Rename
      </Menu.Item>
      <Menu.Item
        className="workspace-menu-item"
        disabled={busy}
        onSelect={() => actions.onPin(chat)}
      >
        <Pin size={16} />
        {chat.pinned ? 'Unpin conversation' : 'Pin conversation'}
      </Menu.Item>
      <Menu.Item
        className="workspace-menu-item"
        disabled={busy}
        onSelect={() => actions.onMove(chat)}
      >
        <FolderInput size={16} />
        Move to project
      </Menu.Item>
      <Menu.Separator className="workspace-menu-separator" />
      <Menu.Item
        className="workspace-menu-item"
        disabled={busy}
        onSelect={() => actions.onArchive(chat)}
      >
        <Archive size={16} />
        Archive
      </Menu.Item>
      <Menu.Item
        className="workspace-menu-item danger-text"
        disabled={busy}
        onSelect={() => actions.onDelete(chat)}
      >
        <Trash2 size={16} />
        Delete conversation
      </Menu.Item>
    </Menu.Group>
  );
}
