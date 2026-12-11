import type { PaneKind, TabState } from '../panes/paneModel.ts';

export interface SavedSessionPane {
  open?: boolean;
  tabs?: TabState;
  sideChatId?: string;
  browserUrl?: string;
  editorFile?: string;
  terminals?: { ids: number[]; active: number };
}

const kinds = new Set<PaneKind>(['editor', 'files', 'diff', 'terminal', 'browser', 'plan', 'canvas', 'pulls', 'sidechat']);

function key(account: string | null | undefined, session: string): string {
  return `redchats.agent.panes.${account ?? 'local'}.${session}`;
}

export function readSessionPane(account: string | null | undefined, session: string): SavedSessionPane {
  if (session.startsWith('pending-')) return {};
  try {
    const value = JSON.parse(localStorage.getItem(key(account, session)) ?? '{}') as SavedSessionPane;
    if (value.tabs && (!Array.isArray(value.tabs.tabs) || value.tabs.tabs.length > 20 ||
        value.tabs.tabs.some((tab) => !kinds.has(tab.kind) || typeof tab.id !== 'string' || typeof tab.label !== 'string'))) {
      delete value.tabs;
    }
    if (value.terminals && (!Array.isArray(value.terminals.ids) || value.terminals.ids.length === 0 ||
        value.terminals.ids.length > 4 || value.terminals.ids.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(value.terminals.ids).size !== value.terminals.ids.length || !value.terminals.ids.includes(value.terminals.active))) {
      delete value.terminals;
    }
    return value;
  } catch {
    return {};
  }
}

export function saveSessionPane(account: string | null | undefined, session: string, update: SavedSessionPane): void {
  if (session.startsWith('pending-')) return;
  try {
    localStorage.setItem(key(account, session), JSON.stringify({ ...readSessionPane(account, session), ...update }));
  } catch {
    // The live tab state remains usable when browser storage is unavailable.
  }
}
