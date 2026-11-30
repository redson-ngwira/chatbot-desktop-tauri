import { useCallback, useEffect, useRef, useState } from 'react';
import CodeChat from './components/CodeChat';
import CodeSidebar from './components/CodeSidebar';
import FilesPane from './components/FilesPane';
import ReviewPane from './components/ReviewPane';
import TerminalPane from './components/TerminalPane';
import BrowserPane from './components/BrowserPane';
import { useCodeChanges } from './hooks/useCodeChanges';
import { useCodeFiles } from './hooks/useCodeFiles';
import { useCodeGit } from './hooks/useCodeGit';
import { useCodeSession } from './hooks/useCodeSession';
import './styles/index.css';

export default function CodeWorkspace({ onBack }: { onBack: () => void }) {
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'files' | 'review' | 'terminal' | 'browser'>('files');
  const refreshRef = useRef<() => void>(() => undefined);
  const onError = useCallback((value: string) => setError(value), []);
  const onChanged = useCallback(() => refreshRef.current(), []);

  const files = useCodeFiles(onError);
  const git = useCodeGit();
  const changes = useCodeChanges(onError, onChanged);
  const session = useCodeSession(onChanged, onError);

  useEffect(() => {
    refreshRef.current = () => {
      files.refreshEntries(files.directory);
      git.refresh();
      changes.refresh();
    };
  }, [files, git, changes]);

  useEffect(() => {
    const terminal = () => setPanel('terminal');
    const browser = () => setPanel('browser');
    window.addEventListener('redchats:open-terminal', terminal);
    window.addEventListener('redchats:open-browser', browser);
    return () => {
      window.removeEventListener('redchats:open-terminal', terminal);
      window.removeEventListener('redchats:open-browser', browser);
    };
  }, []);

  const project = files.root.split('/').filter(Boolean).pop() || '';
  const title = session.messages.find((turn) => turn.role === 'user')?.content.slice(0, 42) || '';

  return (
    <div className="code-workspace">
      {error && (
        <div className="code-global-error" role="alert">
          {error}
          <button onClick={() => setError('')} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}
      <CodeSidebar
        project={project}
        title={title}
        awaiting={session.approvals.length > 0}
        onNewChat={session.reset}
        onOpenFolder={() => void files.openFolder()}
      />
      <CodeChat project={project} branch={git.summary?.branch || ''} session={session} onBack={onBack} />
      <section className="code-right">
        <div className="code-right-tabs">
          <button className={panel === 'files' ? 'is-active' : ''} onClick={() => setPanel('files')}>
            Files
          </button>
          <button className={panel === 'review' ? 'is-active' : ''} onClick={() => setPanel('review')}>
            Review
            {git.summary?.files.length ? <span>{git.summary.files.length}</span> : null}
          </button>
          <button className={panel === 'terminal' ? 'is-active' : ''} onClick={() => setPanel('terminal')}>
            Terminal
          </button>
          <button className={panel === 'browser' ? 'is-active' : ''} onClick={() => setPanel('browser')}>
            Browser
          </button>
        </div>
        {panel === 'files' ? (
          <FilesPane files={files} onOpenFolder={() => void files.openFolder()} />
        ) : panel === 'review' ? (
          <ReviewPane summary={git.summary} error={git.error} onRefresh={git.refresh} />
        ) : panel === 'terminal' ? (
          <TerminalPane project={project} />
        ) : (
          <BrowserPane />
        )}
      </section>
    </div>
  );
}
