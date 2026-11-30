import { useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { dispatchHostAction } from '@workspace/chat-ui';

export type HostSurface = 'chat' | 'temporary' | 'code';

interface Props {
  onSurface: (surface: HostSurface) => void;
}

type MenuName = 'File' | 'Edit' | 'View' | 'Help';

const ITEMS: Record<MenuName, { label: string; shortcut?: string; disabled?: boolean; surface?: HostSurface; action?: 'new-chat' | 'find' | 'toggle-sidebar'; close?: boolean }[]> = {
  File: [
    { label: 'New Window', disabled: true },
    { label: 'New Chat', shortcut: 'Ctrl+N', surface: 'chat', action: 'new-chat' },
    { label: 'New Temporary Chat', shortcut: 'Ctrl+Shift+N', surface: 'temporary' },
    { label: 'New Project…', disabled: true },
    { label: 'Open Folder…', shortcut: 'Ctrl+Shift+O', surface: 'code' },
    { label: 'Close Window', shortcut: 'Ctrl+W', close: true },
    { label: 'Settings', shortcut: 'Ctrl+,', disabled: true },
    { label: 'Quit', shortcut: 'Ctrl+Q', close: true },
  ],
  Edit: [
    { label: 'Undo', shortcut: 'Ctrl+Z', disabled: true },
    { label: 'Redo', shortcut: 'Ctrl+Shift+Z', disabled: true },
    { label: 'Cut', shortcut: 'Ctrl+X', disabled: true },
    { label: 'Copy', shortcut: 'Ctrl+C', disabled: true },
    { label: 'Paste', shortcut: 'Ctrl+V', disabled: true },
    { label: 'Delete', disabled: true },
    { label: 'Select All', shortcut: 'Ctrl+A', disabled: true },
  ],
  View: [
    { label: 'Toggle Sidebar', shortcut: 'Ctrl+Shift+S', action: 'toggle-sidebar' },
    { label: 'Open Terminal', shortcut: 'Ctrl+`', surface: 'code' },
    { label: 'Find', shortcut: 'Ctrl+F', action: 'find' },
    { label: 'Toggle Full Screen', shortcut: 'F11', disabled: true },
  ],
  Help: [
    { label: 'Documentation', disabled: true },
    { label: 'Keyboard Shortcuts', shortcut: 'Ctrl+/', disabled: true },
    { label: 'What’s New', disabled: true },
    { label: 'System Status', disabled: true },
    { label: 'Send Feedback', disabled: true },
    { label: 'About Redchats', disabled: true },
  ],
};

export default function MenuBar({ onSurface }: Props) {
  const [open, setOpen] = useState<MenuName | null>(null);

  async function run(item: (typeof ITEMS)[MenuName][number]) {
    setOpen(null);
    if (item.action) dispatchHostAction(item.action);
    if (item.surface) onSurface(item.surface);
    if (item.close) await getCurrentWindow().close();
  }

  return (
    <div className="host-menu-bar" role="menubar">
      {(Object.keys(ITEMS) as MenuName[]).map((name) => (
        <div key={name} className="host-menu-wrap">
          <button
            role="menuitem"
            aria-expanded={open === name}
            onClick={() => setOpen(open === name ? null : name)}
          >
            {name}
          </button>
          {open === name && (
            <div className="host-menu" role="menu">
              {ITEMS[name].map((item) => (
                <button
                  key={item.label}
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => void run(item)}
                >
                  <span>{item.label}</span>
                  {item.shortcut && <em>{item.shortcut}</em>}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
