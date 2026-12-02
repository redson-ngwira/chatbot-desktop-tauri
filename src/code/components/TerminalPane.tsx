import { Focus, TerminalSquare, X } from 'lucide-react';
import { useProjectTerminal } from '../hooks/useProjectTerminal';
import '@xterm/xterm/css/xterm.css';
import '../styles/terminal.css';

interface Props {
  scope: string;
  accountId: string;
  project: string;
  visible: boolean;
}

export default function TerminalPane({ scope, accountId, project, visible }: Props) {
  const terminal = useProjectTerminal({ scope, accountId });
  const live =
    terminal.status === 'opening' ||
    terminal.status === 'connected' ||
    terminal.status === 'closing';

  return (
    <section className="code-terminal" aria-label="Local project terminal" hidden={!visible}>
      <header>
        <TerminalSquare size={17} aria-hidden />
        <strong>{project || 'Local terminal'}</strong>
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
              aria-label="Close terminal"
              disabled={terminal.status === 'closing'}
            >
              <X size={16} aria-hidden />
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
