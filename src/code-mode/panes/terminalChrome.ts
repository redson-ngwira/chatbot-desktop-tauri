// Terminal-pane prompt chrome: the cwd and user shown in the prompt are
// host facts, not screenshot values. The host exposes the project root
// (the workspace store's `code_root`, else `agent_current_dir`) but no
// OS user, so the user leg stays an explicit placeholder instead of a
// fabricated `name@host`. Outside Tauri both legs are placeholders and
// no host is called. A failed root lookup also falls back to the
// placeholder — never to a made-up path.
import { useEffect, useState } from 'react';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { isTauriAvailable } from './browserPreview.ts';

export const TERMINAL_CWD_PLACEHOLDER = 'unknown (no host cwd)';
export const TERMINAL_USER_PLACEHOLDER = 'unknown@local';

export interface TerminalChrome {
  cwd: string;
  user: string;
  /** True when cwd came from the host (user is still a placeholder). */
  live: boolean;
}

/** Honest fallback used before a host load and whenever it fails. */
export function terminalChromePlaceholder(): TerminalChrome {
  return { cwd: TERMINAL_CWD_PLACEHOLDER, user: TERMINAL_USER_PLACEHOLDER, live: false };
}

/** Resolve the real workspace root; the user leg is never invented. */
export async function loadTerminalChrome(
  invoke?: BridgeInvoke,
  isTauri: boolean = isTauriAvailable(),
): Promise<TerminalChrome> {
  if (!isTauri) return terminalChromePlaceholder();
  const cwd = await resolveWorkspaceRoot(invoke);
  return { cwd, user: TERMINAL_USER_PLACEHOLDER, live: true };
}

/** React mirror: reloads when the selected workspace changes. */
export function useTerminalChrome(): TerminalChrome {
  const [chrome, setChrome] = useState<TerminalChrome>(terminalChromePlaceholder);
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    loadTerminalChrome()
      .then((next) => { if (!cancelled) setChrome(next); })
      .catch(() => { if (!cancelled) setChrome(terminalChromePlaceholder()); });
    return () => { cancelled = true; };
  }, [workspaceRoot]);
  return chrome;
}
