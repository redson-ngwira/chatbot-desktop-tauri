import type { HostAction } from '@workspace/chat-ui';
import type { EditAction } from './editActions';

export type HostSurface = 'chat' | 'temporary' | 'code';
export type NativeAction = 'fullscreen' | 'zoom-in' | 'zoom-out' | 'zoom-reset';

export type MenuItem = {
  label: string;
  shortcut?: string;
  action?: HostAction;
  surface?: HostSurface;
  native?: NativeAction;
  edit?: EditAction;
  close?: boolean;
};

export const menus: Record<string, MenuItem[]> = {
  File: [
    { label: 'New Chat', shortcut: 'N', surface: 'chat', action: 'new-chat' },
    { label: 'New Temporary Chat', shortcut: 'Shift+N', surface: 'temporary' },
    { label: 'New Project…', surface: 'chat', action: 'new-project' },
    { label: 'Code Workspace', surface: 'code' },
    { label: 'Settings', shortcut: ',', surface: 'chat', action: 'settings' },
    { label: 'Close Window', shortcut: 'W', close: true },
    { label: 'Quit', shortcut: 'Q', close: true },
  ],
  Edit: [
    { label: 'Undo', shortcut: 'Z', edit: 'undo' },
    { label: 'Redo', shortcut: 'Shift+Z', edit: 'redo' },
    { label: 'Cut', shortcut: 'X', edit: 'cut' },
    { label: 'Copy', shortcut: 'C', edit: 'copy' },
    { label: 'Paste', shortcut: 'V', edit: 'paste' },
    { label: 'Delete', edit: 'delete' },
    { label: 'Select All', shortcut: 'A', edit: 'select-all' },
  ],
  View: [
    { label: 'Toggle Sidebar', shortcut: 'Shift+S', action: 'toggle-sidebar' },
    { label: 'Find', shortcut: 'F', action: 'find' },
    { label: 'Previous Chat', shortcut: 'Shift+[', surface: 'chat', action: 'previous-chat' },
    { label: 'Next Chat', shortcut: 'Shift+]', surface: 'chat', action: 'next-chat' },
    { label: 'Back', shortcut: '[', surface: 'chat', action: 'back' },
    { label: 'Forward', shortcut: ']', surface: 'chat', action: 'forward' },
    { label: 'Zoom In', shortcut: '=', native: 'zoom-in' },
    { label: 'Zoom Out', shortcut: '-', native: 'zoom-out' },
    { label: 'Actual Size', shortcut: '0', native: 'zoom-reset' },
    { label: 'Toggle Full Screen', shortcut: 'F11', native: 'fullscreen' },
  ],
  Help: [
    { label: 'Help Center', surface: 'chat', action: 'help' },
    { label: 'Keyboard Shortcuts', shortcut: '/', surface: 'chat', action: 'shortcuts' },
    { label: 'Report a Problem', surface: 'chat', action: 'report' },
    { label: 'About Redchats', surface: 'chat', action: 'about' },
  ],
};
