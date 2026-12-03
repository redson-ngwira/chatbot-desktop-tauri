import { useEffect, useRef } from 'react';
import { Focus, Square } from 'lucide-react';
import { useProjectTerminal } from '../hooks/useProjectTerminal';

interface Props {
  scope: string;
  accountId: string;
  projectRoot: string;
  tabId: string;
  visible: boolean;
}

export default function TerminalSession({ scope, accountId, projectRoot, tabId, visible }: Props) {
  const terminal = useProjectTerminal({ scope, accountId, projectRoot, visible });
  const started = useRef(false);
  const { start } = terminal;
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      start();
    }
  }, [start]);
  const live =
    terminal.status === 'opening' ||
    terminal.status === 'connected' ||
    terminal.status === 'closing';

  return (
    <section className="code-terminal-session" role="tabpanel" id={`terminal-panel-${tabId}`}
      aria-labelledby={`terminal-tab-${tabId}`} hidden={!visible}>
      <header>
        <div className="code-terminal-actions">
          {!live && (
            <button type="button" onClick={terminal.start} disabled={!scope}>
              {terminal.status === 'idle' ? 'Start shell' : 'Restart shell'}
            </button>
          )}
          {terminal.status === 'connected' && (
            <button type="button" onClick={terminal.focus} aria-label="Focus terminal">
              <Focus size={16} aria-hidden />
            </button>
          )}
          {live && (
            <button
              type="button"
              onClick={terminal.close}
              aria-label="Stop shell"
              disabled={terminal.status === 'closing'}
            >
              <Square size={13} aria-hidden />
            </button>
          )}
        </div>
      </header>
      {terminal.error && (
        <p className="code-terminal-error" role="alert">
          {terminal.error}
        </p>
      )}
      {terminal.status === 'idle' && (
        <div className="code-terminal-intro">
          <h2>Project terminal</h2>
          <p>
            {scope
              ? 'Start a shell to run commands yourself in the selected folder.'
              : 'Open a project folder to start a shell.'}
          </p>
        </div>
      )}
      {terminal.status === 'opening' && (
        <p className="code-terminal-error" role="status">
          Opening shell…
        </p>
      )}
      <div
        ref={terminal.mount}
        className="code-terminal-screen"
        hidden={terminal.status === 'idle'}
      />
    </section>
  );
}
