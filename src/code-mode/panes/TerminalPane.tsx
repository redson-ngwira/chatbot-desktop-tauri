import { useEffect, useRef, useState } from 'react';
import { Plus, Terminal } from 'lucide-react';
import type { TermLine } from './paneModel.ts';
import { runTerminalCommand } from './paneModel.ts';
import { useTerminalChrome } from './terminalChrome.ts';
import { terminalSizeForElement, useTerminalHost } from './terminalHost.ts';
import './panes.css';

export interface TerminalPaneProps {
  /** Overrides the prompt user/host leg (e.g. a fixture in browser preview). */
  userHost?: string;
  /** Overrides the prompt cwd leg (e.g. a fixture in browser preview). */
  cwd?: string;
}

function PromptLine({ userHost, cwd }: { userHost: string; cwd: string }) {
  return (
    <div className="rp-term-prompt-line">
      <span className="rp-term-path">(</span>
      <span className="rp-term-user" title="The host exposes no OS user name">{userHost}</span>
      <span className="rp-term-path">)-[</span>
      <span>{cwd}</span>
      <span className="rp-term-path">]</span>
    </div>
  );
}

/**
 * Terminal pane. In Tauri this drives ONE real host session (see
 * terminalHost.ts: start/write/resize/close, list-polled status — the
 * host exposes no output text yet, so none is faked) and shows the
 * real workspace root in the prompt (terminalChrome.ts; the OS user
 * is unavailable, so it stays an honest placeholder). In a browser
 * it keeps the fixture shell (`echo`/`pwd`/`ls`/`clear`, else canned)
 * and honest placeholder chrome.
 */
export function TerminalPane({ userHost, cwd }: TerminalPaneProps = {}) {
  const chrome = useTerminalChrome();
  const promptUser = userHost ?? chrome.user;
  const promptCwd = cwd ?? chrome.cwd;
  const [termTabs, setTermTabs] = useState<string[]>(['zsh']);
  const [activeTerm, setActiveTerm] = useState(0);
  const [lines, setLines] = useState<TermLine[]>([]);
  const [input, setInput] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const host = useTerminalHost();

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, input, host.output]);
  const displayLines: TermLine[] = host.isHost
    ? host.output.map((text, i) => ({ id: -(i + 1), kind: 'out', text }))
    : lines;

  const { isHost, resizeTo, ready: hostReady } = host;
  useEffect(() => {
    if (!isHost) return;
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const size = terminalSizeForElement(el.clientWidth, el.clientHeight);
      resizeTo(size.cols, size.rows);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isHost, resizeTo, hostReady]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = input;
    setInput('');
    if (host.isHost) {
      // No local echo: the PTY echoes input itself; output renders
      // from host.output below.
      void host.submitLine(cmd);
    } else {
      setLines((prev) => runTerminalCommand(prev, cmd));
    }
    inputRef.current?.focus();
  };

  const addTab = () => {
    setTermTabs((prev) => {
      const next = [...prev, `zsh ${prev.length + 1}`];
      setActiveTerm(next.length - 1);
      return next;
    });
  };

  return (
    <div className="rp" aria-label="Terminal" onClick={() => inputRef.current?.focus()}>
      <div className="rp-term-strip" role="tablist" aria-label="Terminals">
        {termTabs.map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={i === activeTerm}
            className="rp-term-pill"
            onClick={() => setActiveTerm(i)}
          >
            <Terminal aria-hidden />
            {label}
          </button>
        ))}
        <button type="button" className="rp-icon-btn" aria-label="New terminal" title="New terminal" onClick={addTab}>
          <Plus aria-hidden />
        </button>
      </div>

      {/* No split-terminal button: a second PTY pane is not wired
          (the host exposes one session); a fake split is worse. */}
      <div className="rp-term-subhead">
        <span>{termTabs[activeTerm] ?? 'zsh'}</span>
      </div>

      <div className="rp-term-body" ref={bodyRef}>
        <PromptLine userHost={promptUser} cwd={promptCwd} />
        {displayLines.map((line) =>
          line.kind === 'cmd' ? (
            <div key={line.id} className="rp-term-prompt-line">{line.text}</div>
          ) : (
            <div key={line.id} className="rp-term-out">{line.text}</div>
          ),
        )}
        {host.status ? (
          <div
            className={`rp-term-status${host.status.error ? ' is-error' : ''}`}
            role={host.status.error ? 'alert' : 'status'}
          >{host.status.text}</div>
        ) : null}
        <form className="rp-term-input-row" onSubmit={submit}>
          <span aria-hidden className="rp-term-path">↳ $ </span>
          {input === '' && <span className="rp-caret-block" aria-hidden />}
          <input
            ref={inputRef}
            className="rp-term-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Terminal input"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            style={input === '' ? { caretColor: 'transparent' } : undefined}
          />
        </form>
      </div>
    </div>
  );
}
