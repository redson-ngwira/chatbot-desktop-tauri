import ConversationActionItems, {
  type ConversationActionHandlers,
} from '../features/conversations/ConversationActionItems';
import type { Conversation } from '../shared/types';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {
  CalendarClock,
  Download,
  Moon,
  MoreHorizontal,
  Search,
  Settings2,
  Sun,
} from 'lucide-react';

export default function ConversationMenu({
  empty,
  current,
  actions,
  busy,
  dark,
  configured,
  onFind,
  onExport,
  onSettings,
  onTheme,
  schedulePath,
}: {
  empty: boolean;
  current: Conversation | null;
  actions: ConversationActionHandlers;
  busy: boolean;
  dark: boolean;
  configured: boolean;
  onFind: () => void;
  onExport: () => void;
  onSettings: () => void;
  onTheme: () => void;
  schedulePath?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        className="icon-button"
        aria-label="Conversation options"
        title="Conversation options"
      >
        <MoreHorizontal size={21} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="workspace-menu" align="end" sideOffset={8} collisionPadding={12}>
          {current && !current.archived && (
            <>
              <ConversationActionItems chat={current} busy={busy} actions={actions} />
              <Menu.Separator className="workspace-menu-separator" />
            </>
          )}
          {!empty && (
            <Menu.Item className="workspace-menu-item" onSelect={onFind}>
              <Search size={16} />
              Find in conversation
            </Menu.Item>
          )}
          {!empty && (
            <Menu.Item className="workspace-menu-item" disabled={busy} onSelect={onExport}>
              <Download size={16} />
              Export conversation
            </Menu.Item>
          )}
          {schedulePath && (
            <Menu.Item className="workspace-menu-item" asChild>
              <a href={schedulePath}>
                <CalendarClock size={16} /> Schedule from this chat
              </a>
            </Menu.Item>
          )}
          <Menu.Item className="workspace-menu-item" onSelect={onTheme}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
            {dark ? 'Use light appearance' : 'Use dark appearance'}
          </Menu.Item>
          <Menu.Separator className="workspace-menu-separator" />
          <Menu.Item className="workspace-menu-item" onSelect={onSettings}>
            <Settings2 size={16} />
            Settings
          </Menu.Item>
          <Menu.Label className="workspace-menu-label">
            {configured ? 'Models connected' : 'Connect a model in settings'}
          </Menu.Label>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
