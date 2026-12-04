import { useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { dispatchHostAction, type HostAction } from '@workspace/chat-ui';

export type HostSurface = 'chat' | 'temporary' | 'code';
export type NativeAction = 'fullscreen' | 'zoom-in' | 'zoom-out' | 'zoom-reset';

type Item = {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  action?: HostAction;
  surface?: HostSurface;
  event?: string;
  native?: NativeAction;
  close?: boolean;
  sub?: {
    label: string;
    shortcut?: string;
    event: string;
    surface?: HostSurface;
  }[];
};

const ITEMS: Record<string, Item[]> = {
  File: [
    { label: 'New Window', disabled: true },
    {
      label: 'New Chat',
      shortcut: 'Ctrl+N',
      surface: 'chat',
      action: 'new-chat',
    },
    {
      label: 'New Temporary Chat',
      shortcut: 'Ctrl+Shift+N',
      surface: 'temporary',
    },
    { label: 'New Project…', disabled: true },
    { label: 'Code Workspace', surface: 'code' },
    { label: 'Close Window', shortcut: 'Ctrl+W', close: true },
    { label: 'Settings', shortcut: 'Ctrl+,', action: 'settings' },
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
    {
      label: 'Toggle Sidebar',
      shortcut: 'Ctrl+Shift+S',
      action: 'toggle-sidebar',
    },
    { label: 'Toggle Bottom Panel', shortcut: 'Ctrl+J', disabled: true },
    { label: 'Toggle Pinned Summary', disabled: true },
    {
      label: 'Toggle navigation panel',
      shortcut: 'Ctrl+Shift+E',
      action: 'toggle-sidebar',
    },
    {
      label: 'Switch between Chat and tabs',
      shortcut: 'Alt+Ctrl+B',
      disabled: true,
    },
    { label: 'Find', shortcut: 'Ctrl+F', action: 'find' },
    {
      label: 'Previous Chat',
      shortcut: 'Ctrl+Shift+[',
      action: 'previous-chat',
    },
    { label: 'Next Chat', shortcut: 'Ctrl+Shift+]', action: 'next-chat' },
    { label: 'Back', shortcut: 'Ctrl+[', action: 'back' },
    { label: 'Forward', shortcut: 'Ctrl+]', action: 'forward' },
    { label: 'Zoom In', shortcut: 'Ctrl+Shift+=', native: 'zoom-in' },
    { label: 'Zoom Out', shortcut: 'Ctrl+-', native: 'zoom-out' },
    { label: 'Actual Size', shortcut: 'Ctrl+0', native: 'zoom-reset' },
    { label: 'Toggle Full Screen', shortcut: 'F11', native: 'fullscreen' },
  ],
  Help: [
    { label: 'Documentation', surface: 'chat', action: 'help' },
    { label: 'Keyboard Shortcuts', shortcut: 'Ctrl+/', surface: 'chat', action: 'shortcuts' },
    { label: 'What’s New', disabled: true },
    { label: 'System Status', disabled: true },
    { label: 'Send Feedback', surface: 'chat', action: 'report' },
    { label: 'About Redchats', surface: 'chat', action: 'about' },
  ],
};

function emit(name: string) {
  window.dispatchEvent(new CustomEvent(name));
}

export default function MenuBar({
  onSurface,
  onNative,
}: {
  onSurface: (surface: HostSurface) => void;
  onNative: (action: NativeAction) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);

  async function run(item: Item) {
    setOpen(null);
    if (item.action) dispatchHostAction(item.action);
    if (item.native) onNative(item.native);
    if (item.surface) onSurface(item.surface);
    if (item.event) {
      if (item.surface) window.setTimeout(() => emit(item.event!), 60);
      else emit(item.event);
    }
    if (item.close) await getCurrentWindow().close();
  }

  return (
    <div className="host-menu-bar" role="menubar">
      {Object.entries(ITEMS).map(([name, items]) => (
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
              {items.map((item) =>
                item.sub ? (
                  <div key={item.label} className="host-submenu-wrap">
                    <button className="host-submenu-trigger" role="menuitem">
                      {item.label} ›
                    </button>
                    <div className="host-submenu">
                      {item.sub.map((child) => (
                        <button
                          key={child.label}
                          role="menuitem"
                          onClick={() => {
                            setOpen(null);
                            if (child.surface) {
                              onSurface(child.surface);
                              window.setTimeout(() => emit(child.event), 60);
                            } else {
                              emit(child.event);
                            }
                          }}
                        >
                          <span>{child.label}</span>
                          {child.shortcut && <em>{child.shortcut}</em>}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    key={item.label}
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => void run(item)}
                  >
                    <span>{item.label}</span>
                    {item.shortcut && <em>{item.shortcut}</em>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
