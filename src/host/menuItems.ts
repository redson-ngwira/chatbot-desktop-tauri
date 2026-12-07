import type { HostAction } from '@workspace/chat-ui';
import type { EditAction } from './editActions';

// K1 single binding table home (keyboard-focus spec K1/K4, PLAN F15-T1):
// every row carries a stable action `id` and a dispatch `context`; menus,
// hints, dispatch and the (15b) cheatsheet/palette all derive from this
// table — no second hand-kept list. `shortcut` keeps the standing host
// syntax (primary-modifier suffix, e.g. 'N', 'Shift+P'; bare 'F11'), so
// MenuBar rendering/dispatch is unchanged. No vim/emacs editing-mode
// context exists (K10 rejected); platform text keys are never intercepted.

export type HostSurface = 'chat' | 'temporary' | 'code';
export type NativeAction = 'fullscreen' | 'zoom-in' | 'zoom-out' | 'zoom-reset';
export type BindingContext =
  | 'global' | 'chat' | 'code' | 'composer' | 'approval' | 'list' | 'editor';

export type MenuItem = {
  /** Stable binding/action id (K1); distinct from the frozen HostAction. */
  id: string;
  /** Context the chord fires in (K1); dispatch consults it before firing. */
  context: BindingContext;
  label: string;
  shortcut?: string;
  action?: HostAction;
  surface?: HostSurface;
  native?: NativeAction;
  edit?: EditAction;
  close?: boolean;
};

/** One unified table row projected from `menus` + `codeBindings`. */
export type BindingRow = {
  id: string;
  label: string;
  context: BindingContext;
  shortcut?: string;
  /** Full single chord for non-primary bindings (e.g. 'shift+tab'). */
  chord?: string;
  surface?: HostSurface;
  /** Who dispatches it today: standing MenuBar, or the 15b/F5 consumers. */
  dispatch: 'host-menu' | '15b' | 'unbound';
  unboundReason?: string;
};

export type CodeBinding = Omit<BindingRow, 'dispatch'> & {
  dispatch: '15b' | 'unbound';
};

export const menus: Record<string, MenuItem[]> = {
  File: [
    { id: 'file.new-chat', context: 'chat', label: 'New Chat', shortcut: 'N', surface: 'chat', action: 'new-chat' },
    { id: 'file.new-temporary-chat', context: 'chat', label: 'New Temporary Chat', shortcut: 'Shift+N', surface: 'temporary' },
    { id: 'file.new-project', context: 'chat', label: 'New Project…', surface: 'chat', action: 'new-project' },
    { id: 'file.settings', context: 'chat', label: 'Settings', shortcut: ',', surface: 'chat', action: 'settings' },
    { id: 'window.close', context: 'global', label: 'Close Window', shortcut: 'W', close: true },
    { id: 'app.quit', context: 'global', label: 'Quit', shortcut: 'Q', close: true },
  ],
  Edit: [
    { id: 'edit.undo', context: 'editor', label: 'Undo', shortcut: 'Z', edit: 'undo' },
    { id: 'edit.redo', context: 'editor', label: 'Redo', shortcut: 'Shift+Z', edit: 'redo' },
    { id: 'edit.cut', context: 'editor', label: 'Cut', shortcut: 'X', edit: 'cut' },
    { id: 'edit.copy', context: 'editor', label: 'Copy', shortcut: 'C', edit: 'copy' },
    { id: 'edit.paste', context: 'editor', label: 'Paste', shortcut: 'V', edit: 'paste' },
    { id: 'edit.delete', context: 'editor', label: 'Delete', edit: 'delete' },
    { id: 'edit.select-all', context: 'editor', label: 'Select All', shortcut: 'A', edit: 'select-all' },
  ],
  View: [
    { id: 'view.toggle-sidebar', context: 'global', label: 'Toggle Sidebar', shortcut: 'Shift+S', action: 'toggle-sidebar' },
    { id: 'view.find', context: 'global', label: 'Find', shortcut: 'F', action: 'find' },
    { id: 'view.previous-chat', context: 'chat', label: 'Previous Chat', shortcut: 'Shift+[', surface: 'chat', action: 'previous-chat' },
    { id: 'view.next-chat', context: 'chat', label: 'Next Chat', shortcut: 'Shift+]', surface: 'chat', action: 'next-chat' },
    { id: 'view.back', context: 'chat', label: 'Back', shortcut: '[', surface: 'chat', action: 'back' },
    { id: 'view.forward', context: 'chat', label: 'Forward', shortcut: ']', surface: 'chat', action: 'forward' },
    { id: 'view.zoom-in', context: 'global', label: 'Zoom In', shortcut: '=', native: 'zoom-in' },
    { id: 'view.zoom-out', context: 'global', label: 'Zoom Out', shortcut: '-', native: 'zoom-out' },
    { id: 'view.zoom-reset', context: 'global', label: 'Actual Size', shortcut: '0', native: 'zoom-reset' },
    { id: 'view.fullscreen', context: 'global', label: 'Toggle Full Screen', shortcut: 'F11', native: 'fullscreen' },
  ],
  Help: [
    { id: 'help.help-center', context: 'chat', label: 'Help Center', surface: 'chat', action: 'help' },
    { id: 'help.keyboard-shortcuts', context: 'chat', label: 'Keyboard Shortcuts', shortcut: '/', surface: 'chat', action: 'shortcuts' },
    { id: 'help.report-problem', context: 'chat', label: 'Report a Problem', surface: 'chat', action: 'report' },
    { id: 'help.about', context: 'chat', label: 'About Redchats', surface: 'chat', action: 'about' },
  ],
};

// Code-mode rows (K1 contexts; dispatch lands with the 15b/F5 consumers
// that own palette/quick-open/composer/tab-strip — rows are recorded here
// in 15a, rendered nowhere yet). Pane tabs adopt ⌘/Ctrl+1…6 as the one
// scheme (K6/V-03); the F6 walk stays the unmodified-key alternative and
// is deliberately not a second binding-row scheme.
const paneTabBindings: CodeBinding[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: `pane.tab.${n}`,
  label: `Pane ${n}`,
  context: 'list',
  shortcut: String(n),
  surface: 'code',
  dispatch: '15b',
}));

export const codeBindings: readonly CodeBinding[] = [
  ...paneTabBindings,
  { id: 'quick-open.open', context: 'code', label: 'Quick Open', shortcut: 'P', surface: 'code', dispatch: '15b' },
  { id: 'command-palette.open', context: 'code', label: 'Command Palette', shortcut: 'Shift+P', surface: 'code', dispatch: '15b' },
  // Same chord as help.keyboard-shortcuts, different context (K1/K8).
  { id: 'model.cycle', context: 'code', label: 'Cycle Model', shortcut: '/', surface: 'code', dispatch: '15b' },
  { id: 'composer.mode-cycle', context: 'composer', label: 'Cycle Mode (Ask → Plan → Build)', chord: 'shift+tab', dispatch: '15b' },
  { id: 'composer.steer', context: 'composer', label: 'Steer Current Run', shortcut: 'Enter', dispatch: '15b' },
  // K5/C-41: conversation's textarea handler already consumes Ctrl+R
  // in the composer (it preventDefaults first); the row lives here so
  // the table/cheatsheet/palette name one chord for one job (P is
  // quick-open) and the 15b dispatch proves it never double-fires.
  { id: 'composer.history-search', context: 'composer', label: 'Prompt History Search', shortcut: 'R', dispatch: '15b' },
  // C-49 expand-all: Timeline already exposes expandAll/onExpandAllChange
  // (the 15b HostApp seam toggles it at the F21 live mount). Primary-
  // modifier syntax like every row ('O' -> Ctrl+O / Cmd+O by platform).
  { id: 'transcript.expand-all', context: 'code', label: 'Expand/Collapse All Transcript', shortcut: 'O', dispatch: '15b' },
  // OS-reserved chords a webview cannot reliably receive are recorded
  // unbound with the reason, never promised as bindings (K4/K8).
  {
    id: 'os.app-switcher', context: 'global', label: 'Application Switcher (OS)',
    chord: 'meta+tab', dispatch: 'unbound',
    unboundReason: 'OS-reserved app-switcher chord; the webview cannot reliably receive it.',
  },
  {
    id: 'os.launcher-search', context: 'global', label: 'OS Launcher Search',
    chord: 'meta+space', dispatch: 'unbound',
    unboundReason: 'OS-reserved launcher chord; the webview cannot reliably receive it.',
  },
  {
    id: 'os.secure-attention', context: 'global', label: 'Secure Attention (OS)',
    chord: 'ctrl+alt+delete', dispatch: 'unbound',
    unboundReason: 'OS secure-attention chord; applications cannot bind it.',
  },
];

/** The single K1 table: host-menu rows projected from `menus`, then the
 * recorded Code rows. Rendering/dispatch consumers read only this. */
export const bindingTable: readonly BindingRow[] = [
  ...Object.values(menus).flat().map((item): BindingRow => ({
    id: item.id,
    label: item.label,
    context: item.context,
    shortcut: item.shortcut,
    surface: item.surface,
    dispatch: 'host-menu',
  })),
  ...codeBindings,
];
