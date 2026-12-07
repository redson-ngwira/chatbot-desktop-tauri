// Binding-action → consumer-intent mapping (F21 live host mount,
// S-17). Pure half of the HostApp handleCodeAction seam + the
// CommandPalette onExecute seam: both feed stable K1 action ids
// here, and CodeModeRoot (shell-active-pane), the Timeline seam
// (expand-all), and ModeModelControls (mode/model cycle) consume
// the intents. `composer-owned` actions (steer/history-search)
// are executed by the conversation textarea handler, which
// preventDefaults first — the host listener therefore never
// double-fires them; they map to an explicit no-op intent here
// rather than pretending a second executor exists.

import { paneTabIndex } from './keymap.ts';

export type CodeActionIntent =
  | { kind: 'pane-tab'; index: number }
  | { kind: 'palette' }
  | { kind: 'quick-open' }
  | { kind: 'expand-all' }
  | { kind: 'mode-cycle' }
  | { kind: 'model-cycle' }
  | { kind: 'composer-owned' }
  | { kind: 'unhandled' };

export function codeActionIntent(actionId: string): CodeActionIntent {
  const tab = paneTabIndex(actionId);
  if (tab !== null) return { kind: 'pane-tab', index: tab };
  switch (actionId) {
    case 'command-palette.open': return { kind: 'palette' };
    case 'quick-open.open': return { kind: 'quick-open' };
    case 'transcript.expand-all': return { kind: 'expand-all' };
    case 'composer.mode-cycle': return { kind: 'mode-cycle' };
    case 'model.cycle': return { kind: 'model-cycle' };
    case 'composer.steer':
    case 'composer.history-search':
      return { kind: 'composer-owned' };
    default: return { kind: 'unhandled' };
  }
}
