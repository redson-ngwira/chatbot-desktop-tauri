import { useEffect, useId, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as Emulator } from '@xterm/xterm';
import { Plus, Terminal, X } from 'lucide-react';
import { useTerminalHost } from './terminalHost.ts';
import { readSessionPane, saveSessionPane } from '../app/sessionPaneStorage.ts';
import '@xterm/xterm/css/xterm.css';
import './panes.css';

function TerminalSession({ active, id, workspace }: { active: boolean; id: string; workspace?: string }) {
  const surface = useRef<HTMLDivElement>(null);
  const terminal = useRef<Emulator>(null);
  const fit = useRef<FitAddon>(null);
  const host = useTerminalHost((text) => terminal.current?.write(text), workspace);
  const { isHost, ready, resizeTo, writeInput } = host;

  useEffect(() => {
    if (!isHost || !surface.current) return;
    const styles = getComputedStyle(surface.current);
    const emulator = new Emulator({
      cursorBlink: true,
      disableStdin: true,
      fontSize: 13,
      scrollback: 3000,
      theme: {
        background: styles.getPropertyValue('--cm-bg').trim(),
        foreground: styles.getPropertyValue('--cm-fg').trim(),
      },
    });
    const sizing = new FitAddon();
    emulator.loadAddon(sizing);
    emulator.open(surface.current);
    const data = emulator.onData((text) => { void writeInput(text); });
    const resize = emulator.onResize(({ cols, rows }) => resizeTo(cols, rows));
    terminal.current = emulator;
    fit.current = sizing;
    return () => {
      data.dispose();
      resize.dispose();
      emulator.dispose();
      terminal.current = null;
      fit.current = null;
    };
  }, [isHost, resizeTo, writeInput]);

  useEffect(() => {
    const element = surface.current;
    const emulator = terminal.current;
    if (!element || !emulator) return;
    emulator.options.disableStdin = !ready;
    if (!active || !ready) return;
    const resize = () => {
      fit.current?.fit();
      resizeTo(emulator.cols, emulator.rows);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, ready, resizeTo]);

  return (
    <div className="rp-term-session" hidden={!active} role="tabpanel" id={`terminal-panel-${id}`} aria-labelledby={`terminal-tab-${id}`}>
      <div className="rp-term-subhead">{host.project ?? 'Terminal'}</div>
      {host.status ? <div className={`rp-term-status${host.status.error ? ' is-error' : ''}`}
        role={host.status.error ? 'alert' : 'status'}>{host.status.text}</div> : null}
      {host.isHost ? <div ref={surface} className="rp-term-emulator" aria-label="Workspace terminal" />
        : <p>Open Redchats Desktop to use the workspace terminal.</p>}
    </div>
  );
}

export function TerminalPane({ visible = true, workspace, accountId, sessionId }: {
  visible?: boolean; workspace?: string; accountId?: string | null; sessionId?: string;
} = {}) {
  const group = useId();
  const [restored] = useState(() => sessionId ? readSessionPane(accountId, sessionId).terminals : undefined);
  const [terminals, setTerminals] = useState(restored?.ids ?? [1]);
  const [active, setActive] = useState(restored?.active ?? 1);
  const nextId = useRef(Math.max(...terminals) + 1);
  useEffect(() => {
    if (sessionId) saveSessionPane(accountId, sessionId, { terminals: { ids: terminals, active } });
  }, [accountId, sessionId, terminals, active]);

  return (
    <div className="rp" aria-label="Terminal">
      <div className="rp-term-strip" role="tablist" aria-label="Terminals">
        {terminals.map((id) => (
          <span className="rp-term-tab-wrap" key={id}>
            <button id={`terminal-tab-${group}-${id}`} type="button" role="tab" aria-controls={`terminal-panel-${group}-${id}`}
              aria-selected={id === active} className="rp-term-pill" onClick={() => setActive(id)}>
              <Terminal aria-hidden /> Terminal {id}
            </button>
            {terminals.length > 1 ? (
              <button type="button" className="rp-icon-btn" aria-label={`Close terminal ${id}`} onClick={() => {
                const remaining = terminals.filter((item) => item !== id);
                setTerminals(remaining);
                if (active === id) setActive(remaining[Math.max(0, terminals.indexOf(id) - 1)]);
              }}><X aria-hidden /></button>
            ) : null}
          </span>
        ))}
        <button type="button" className="rp-icon-btn" aria-label="New terminal" title="New terminal"
          disabled={terminals.length >= 4} onClick={() => {
            const id = nextId.current++;
            setTerminals((current) => [...current, id]);
            setActive(id);
          }}><Plus aria-hidden /></button>
      </div>
      {terminals.map((id) => <TerminalSession key={id} id={`${group}-${id}`} active={visible && active === id} workspace={workspace} />)}
    </div>
  );
}
