import { useCallback, useEffect, useRef, useState } from 'react';
import { Channel, invoke } from '@tauri-apps/api/core';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { Focus, Plus, Square, SquareTerminal, X } from 'lucide-react';
import '@xterm/xterm/css/xterm.css';

/**
 * Local project terminals (rewrite slice: verification).
 *
 * Fresh reimplementation of the old terminal pane/session/hook trio
 * (`TerminalPane` + `TerminalSession` + `useProjectTerminal`) in one file.
 * Behaviour carried over:
 * - Up to {@link MAX_TERMINAL_TABS} shell tabs, roving-tabindex tab list
 *   with Arrow/Home/End navigation and focus restored after a close.
 * - Each tab is an xterm.js session backed by the *host* terminal commands
 *   (not in the code-next bridge, so invoked directly below with the exact
 *   names/args the old hook used): `terminal_start`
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
 * explicit refit in the session below. Unmounting a tab (its close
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

type TerminalEvent =
  | { type: 'output'; data: string }
  | { type: 'exit'; status: number | null }
  | { type: 'error'; message: string };

type TerminalStatus = 'idle' | 'opening' | 'connected' | 'closing' | 'closed' | 'failed';

interface TerminalTab {
  id: string;
  title: string;
}

function decodeOutput(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
}

function terminalDimensions(term: Terminal): { cols: number; rows: number } {
  return {
    cols: Math.max(2, Math.min(500, term.cols)),
    rows: Math.max(2, Math.min(300, term.rows)),
  };
}

function TerminalSessionNext({
  scope,
  accountId,
  projectRoot,
  tabId,
  visible,
}: {
  scope: string;
  accountId: string;
  projectRoot: string;
  tabId: string;
  visible: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(visible);
  shownRef.current = visible;
  const inputSuspendedRef = useRef(false);
  const focusRef = useRef<(() => void) | undefined>(undefined);
  const resizeRef = useRef<(() => void) | undefined>(undefined);
  const startedRef = useRef(false);

  const [run, setRun] = useState<{ scope: string; id: string }>();
  const [status, setStatus] = useState<TerminalStatus>('idle');
  const [error, setError] = useState('');

  const current = run?.scope === scope ? run : undefined;

  const start = useCallback(() => {
    if (!scope) return;
    inputSuspendedRef.current = false;
    setError('');
    setStatus('opening');
    setRun({ scope, id: crypto.randomUUID() });
  }, [scope]);

  function close() {
    if (status !== 'connected' || !current) {
      setRun(undefined);
      setStatus('idle');
      setError('');
      return;
    }
    inputSuspendedRef.current = true;
    setStatus('closing');
    void invoke('terminal_close', { id: current.id })
      .then(() => {
        setStatus('closed');
        setError('');
      })
      .catch((failure: unknown) => {
        inputSuspendedRef.current = false;
        setError(String(failure));
        setStatus('connected');
      });
  }

  // Auto-start once on mount (the pane only mounts a session for a tab
  // the user explicitly adds). A later scope change does not auto-restart:
  // the header then offers Start/Restart against the new scope.
  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true;
      start();
    }
  }, [start]);

  // Re-showing a hidden session: the ResizeObserver refits on the size
  // change, and this covers the case where it does not fire. Focus is
  // deliberately not stolen; the header Focus button (or startup, when
  // shown) focuses the terminal.
  useEffect(() => {
    if (visible) resizeRef.current?.();
  }, [visible]);

  useEffect(() => {
    const element = mountRef.current;
    if (!element || !current) return;

    let disposed = false;
    let running = false;
    let exited = false;
    let requestInFlight = true;
    let written: Promise<void> = Promise.resolve();
    let pendingBytes = 0;
    const { id } = current;

    const terminal = new Terminal({
      allowProposedApi: false,
      cursorBlink: true,
      convertEol: false,
      fontSize: 13,
      screenReaderMode: true,
      scrollback: 2500,
      theme: { background: '#161a20', foreground: '#e3e8ef', cursor: '#e3e8ef' },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(element);
    focusRef.current = () => terminal.focus();

    function resize() {
      if (!element?.clientWidth || !element.clientHeight) return;
      try {
        fit.fit();
      } catch {
        return;
      }
      if (running) {
        void invoke('terminal_resize', { id, ...terminalDimensions(terminal) }).catch(
          () => undefined,
        );
      }
    }
    resizeRef.current = resize;

    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();

    const channel = new Channel<TerminalEvent>((event) => {
      if (disposed) return;
      if (event.type === 'output') {
        terminal.write(decodeOutput(event.data));
      } else if (event.type === 'exit') {
        exited = true;
        running = false;
        terminal.writeln(
          `\r\nShell exited${event.status === null ? '' : ` (status ${event.status})`}.`,
        );
        setStatus('closed');
      } else {
        setError(event.message);
      }
    });

    const subscription = terminal.onData((data) => {
      if (!running || disposed || inputSuspendedRef.current) return;
      const size = new TextEncoder().encode(data).length;
      if (pendingBytes + size > 32 * 1024) {
        setError('Input is too large. Paste a smaller section.');
        return;
      }
      pendingBytes += size;
      written = written
        .then(async () => {
          if (!disposed && running && !inputSuspendedRef.current) {
            await invoke('terminal_write', { id, bytes: data });
          }
        })
        .catch((failure: unknown) => {
          if (!disposed) setError(String(failure));
        })
        .finally(() => {
          pendingBytes -= size;
        });
    });

    void invoke('terminal_start', {
      id,
      accountId,
      projectRoot,
      ...terminalDimensions(terminal),
      events: channel,
    })
      .then(async () => {
        requestInFlight = false;
        if (disposed) {
          await invoke('terminal_close', { id });
          return;
        }
        if (exited) return;
        running = true;
        setStatus('connected');
        resize();
        if (shownRef.current) terminal.focus();
      })
      .catch((failure: unknown) => {
        requestInFlight = false;
        if (!disposed) {
          setError(String(failure));
          setStatus('failed');
        }
      });

    return () => {
      disposed = true;
      running = false;
      focusRef.current = undefined;
      if (resizeRef.current === resize) resizeRef.current = undefined;
      observer.disconnect();
      subscription.dispose();
      terminal.dispose();
      if (!requestInFlight) void invoke('terminal_close', { id }).catch(() => undefined);
    };
  }, [accountId, current, projectRoot]);

  const live = status === 'opening' || status === 'connected' || status === 'closing';
  const shownStatus = current ? status : 'idle';

  return (
    <section
      className="cn-terminal__session"
      role="tabpanel"
      id={`cn-terminal-panel-${tabId}`}
      aria-labelledby={`cn-terminal-tab-${tabId}`}
      hidden={!visible}
    >
      <header className="cn-terminal__session-head">
        <div className="cn-terminal__actions">
          {!live && (
            <button
              type="button"
              className="cn-btn cn-btn--sm"
              onClick={start}
              disabled={!scope}
            >
              {shownStatus === 'idle' ? 'Start shell' : 'Restart shell'}
            </button>
          )}
          {status === 'connected' && (
            <button
              type="button"
              className="cn-btn cn-btn--sm cn-btn--icon"
              onClick={() => focusRef.current?.()}
              aria-label="Focus terminal"
            >
              <Focus size={16} aria-hidden />
            </button>
          )}
          {live && (
            <button
              type="button"
              className="cn-btn cn-btn--sm cn-btn--icon"
              onClick={close}
              aria-label="Stop shell"
              disabled={status === 'closing'}
            >
              <Square size={13} aria-hidden />
            </button>
          )}
        </div>
      </header>
      {current && error && (
        <p className="cn-terminal__error" role="alert">
          {error}
        </p>
      )}
      {shownStatus === 'idle' && (
        <div className="cn-terminal__intro">
          <h2>Project terminal</h2>
          <p>
            {scope
              ? 'Start a shell to run commands yourself in the selected folder.'
              : 'Open a project folder to start a shell.'}
          </p>
        </div>
      )}
      {shownStatus === 'opening' && (
        <p className="cn-terminal__error" role="status">
          Opening shell…
        </p>
      )}
      <div
        ref={mountRef}
        className="cn-terminal__screen"
        hidden={shownStatus === 'idle'}
      />
    </section>
  );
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
