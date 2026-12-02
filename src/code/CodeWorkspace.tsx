import { useCallback, useEffect, useRef, useState } from 'react';
import CodeChat from './components/CodeChat';
import CodeSidebar from './components/CodeSidebar';
import FilesPane from './components/FilesPane';
import ReviewPane from './components/ReviewPane';
import Changes from './components/Changes';
import { useCodeChanges } from './hooks/useCodeChanges';
import { useCodeFiles } from './hooks/useCodeFiles';
import { useCodeGit } from './hooks/useCodeGit';
import { useCodeSession } from './hooks/useCodeSession';
import './styles/index.css';

export default function CodeWorkspace() {
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'files' | 'review'>('files');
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
    if (files.root) {
      git.refresh();
      changes.refresh();
    }
  }, [files.root, git.refresh, changes.refresh]);

  const project = files.root.split(/[\\/]/).filter(Boolean).pop() || '';
  async function openFolder() {
    if (session.busy || files.opening) return;
    if (await files.openFolder()) {
      session.reset();
      setPanel('files');
    }
  }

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
        busy={session.busy || files.opening}
        onOpenFolder={() => void openFolder()}
      />
      <CodeChat
        project={project}
        branch={git.summary?.branch || ''}
        session={session}
        folderReady={!!files.root && !files.opening}
      />
      <section className="code-right" aria-label="Project files and changes">
        <div className="code-right-tabs" role="group" aria-label="Project panel">
          <button
            type="button"
            aria-pressed={panel === 'files'}
            className={panel === 'files' ? 'is-active' : ''}
            onClick={() => setPanel('files')}
          >
            Files
          </button>
          <button
            type="button"
            aria-pressed={panel === 'review'}
            className={panel === 'review' ? 'is-active' : ''}
            onClick={() => setPanel('review')}
          >
            Review
            {changes.changes.length ? <span>{changes.changes.length}</span> : null}
          </button>
        </div>
        {panel === 'files' ? (
          <FilesPane
            files={files}
            onOpenFolder={() => void openFolder()}
            canOpenFolder={!session.busy && !files.opening}
          />
        ) : (
          <div className="code-review-stack">
            <Changes changes={changes.changes} onReview={changes.review} onUndo={changes.undo} />
            <ReviewPane summary={git.summary} error={git.error} onRefresh={git.refresh} />
          </div>
        )}
      </section>
    </div>
  );
}
