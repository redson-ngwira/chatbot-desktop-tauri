import { useRef, useState } from 'react';
import { Plus, SquareTerminal, X } from 'lucide-react';
import { TerminalSessionNext } from './TerminalSessionNext';

/**
 * Local project terminals (rewrite slice: verification).
 *
 * Fresh reimplementation of the old terminal pane/session/hook trio
 * (`TerminalPane` + `TerminalSession` + `useProjectTerminal`).
 * Behaviour carried over:
 * - Up to {@link MAX_TERMINAL_TABS} shell tabs, roving-tabindex tab list
 *   with Arrow/Home/End navigation and focus restored after a close.
 * - Each tab is an xterm.js session backed by the *host* terminal commands
 *   (not in the code-next bridge, so invoked directly by the session
 *   component with the exact names/args the old hook used): `terminal_start`
 *   `{ id, accountId, projectRoot, cols, rows, events }`, `terminal_write`
 *   `{ id, bytes }`, `terminal_resize` `{ id, cols, rows }`,
 *   `terminal_close` `{ id }`.
 * - Input is serialized, pending input is capped at 32 KiB, terminal
 *   scrollback is 2500 lines, dimensions are clamped (cols 2–500,
 *   rows 2–300), and a stop suspends input until the close settles.
 *
 * Visibility contract (important): the coordinator must keep this pane
 * *mounted* and toggle `visible` (the pane renders `hidden` instead of
 * unmounting). Hiding never unmounts a session, disposes a terminal, or
 * closes a shell: every tab stays mounted, non-selected/hidden sessions
 * are `hidden`, and re-showing refits via the ResizeObserver plus the
 * explicit refit in the session component. Unmounting a tab (its close
 * button) is the only per-session teardown besides unmounting the pane.
 *
 * `scope` is the old opaque scope key (`taskScope(accountId, root)`);
 * changing it orphans the current run (its terminal is disposed and the
 * shell closed by effect cleanup) and the pane offers Start/Restart for
 * the new scope, exactly as the old hook did. Sessions auto-start once
 * on mount when a scope is present.
 *
 * Styling: `cn-terminal*` class hooks only, no CSS ships here. The styles
 * slice must give `.cn-terminal` / `.cn-terminal__session` their flex
 * layout *and* `[hidden] { display: none }` rules (a flex container
 * overrides the UA `[hidden]` rule), plus a definite-height
 * `.cn-terminal__screen` (the xterm viewport needs a size to fit into).
 */

export const MAX_TERMINAL_TABS = 4;

export interface TerminalPaneNextProps {
  /** Opaque project scope key; empty means no project is open. */
  scope: string;
  accountId: string;
  projectRoot: string;
  /** Display name for the selected project; falls back to a generic title. */
  project?: string;
  /**
   * Whether the pane is currently the visible inspector panel. The
   * coordinator keeps the pane mounted while this is false (see the
   * visibility contract above); default `true`.
   */
  visible?: boolean;
}

interface TerminalTab {
  id: string;
  title: string;
}

export function TerminalPaneNext({
  scope,
  accountId,
  projectRoot,
  project = '',
  visible = true,
}: TerminalPaneNextProps) {
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [selected, setSelected] = useState('');
  const sequenceRef = useRef(0);
  const tabListRef = useRef<HTMLDivElement>(null);

  function startTab() {
    if (!scope || tabs.length >= MAX_TERMINAL_TABS) return;
    const id = crypto.randomUUID();
    const title = `Shell ${++sequenceRef.current}`;
    setTabs((currentTabs) => [...currentTabs, { id, title }]);
    setSelected(id);
  }

  function selectTab(index: number) {
    const tab = tabs[index];
    if (!tab) return;
    setSelected(tab.id);
    const target = tabListRef.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[index];
    target?.focus();
  }

  function closeTab() {
    const at = tabs.findIndex((tab) => tab.id === selected);
    const remaining = tabs.filter((tab) => tab.id !== selected);
    setTabs(remaining);
    setSelected((remaining[at] ?? remaining[at - 1])?.id ?? '');
    // The tab buttons are restored on the next paint after removing a shell.
    requestAnimationFrame(() =>
      tabListRef.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus(),
    );
  }

  return (
    <section className="cn-terminal" aria-label="Local project terminals" hidden={!visible}>
      <header className="cn-terminal__head">
        <SquareTerminal size={17} aria-hidden />
        <strong>{project || 'Local terminal'}</strong>
        <div className="cn-terminal__actions">
          <button
            type="button"
            className="cn-btn cn-btn--sm"
            onClick={startTab}
            disabled={!scope || tabs.length >= MAX_TERMINAL_TABS}
          >
            <Plus size={14} aria-hidden /> {tabs.length ? 'New shell' : 'Start shell'}
          </button>
          {selected && (
            <button
              type="button"
              className="cn-btn cn-btn--sm cn-btn--icon"
              onClick={closeTab}
              aria-label="Close current terminal tab"
            >
              <X size={15} aria-hidden />
            </button>
          )}
        </div>
      </header>
      {tabs.length > 0 ? (
        <div className="cn-terminal__tabs" role="tablist" aria-label="Project shells" ref={tabListRef}>
          {tabs.map((tab, index) => (
            <button
              type="button"
              role="tab"
              id={`cn-terminal-tab-${tab.id}`}
              key={tab.id}
              className="cn-terminal__tab"
              aria-selected={selected === tab.id}
              aria-controls={`cn-terminal-panel-${tab.id}`}
              tabIndex={selected === tab.id ? 0 : -1}
              onClick={() => setSelected(tab.id)}
              onKeyDown={(event) => {
                let next: number;
                if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
                else if (event.key === 'ArrowLeft')
                  next = (index + tabs.length - 1) % tabs.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = tabs.length - 1;
                else return;
                event.preventDefault();
                selectTab(next);
              }}
            >
              {tab.title}
            </button>
          ))}
        </div>
      ) : (
        <div className="cn-terminal__intro">
          <h2>Project terminal</h2>
          <p>
            {scope
              ? 'Start a shell in the selected folder.'
              : 'Open a project folder to start a shell.'}
          </p>
        </div>
      )}
      {/* Every tab stays mounted; only the selected, visible one is shown.
          Hiding the pane (`visible=false`) must not unmount sessions. */}
      {tabs.map((tab) => (
        <TerminalSessionNext
          key={tab.id}
          tabId={tab.id}
          scope={scope}
          accountId={accountId}
          projectRoot={projectRoot}
          visible={visible && selected === tab.id}
        />
      ))}
    </section>
  );
}

export default TerminalPaneNext;
