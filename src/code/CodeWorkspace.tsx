import { useCallback, useEffect, useRef, useState } from 'react';
import CodeChat from './components/CodeChat';
import CodeSidebar from './components/CodeSidebar';
import FilesPane from './components/FilesPane';
import ReviewPane from './components/ReviewPane';
import Changes from './components/Changes';
import { useCodeAccount } from './hooks/useCodeAccount';
import { taskScope } from './taskHistory';
import { useCodeChanges } from './hooks/useCodeChanges';
import { useCodeFiles } from './hooks/useCodeFiles';
import { useCodeGit } from './hooks/useCodeGit';
import { useCodeSession } from './hooks/useCodeSession';
import './styles/index.css';

export default function CodeWorkspace({
  visible,
  onChat,
}: {
  visible: boolean;
  onChat: () => void;
}) {
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'files' | 'review'>('files');
  const refreshRef = useRef<() => void>(() => undefined);
  const onError = useCallback((value: string) => setError(value), []);
  const onChanged = useCallback(() => refreshRef.current(), []);

  const { account, checking, error: accountError, retry } = useCodeAccount(visible);
  const accountId = account?.id ?? '';
  const files = useCodeFiles(accountId, onError);
  const scope = taskScope(accountId, files.root);
  const git = useCodeGit(scope);
  const changes = useCodeChanges(scope, onError, onChanged);
  const session = useCodeSession(scope, account?.models ?? [], onChanged, onError);

  useEffect(() => {
    refreshRef.current = () => {
      if (!files.root) return;
      files.refreshEntries(files.directory);
      git.refresh();
      changes.refresh();
    };
  }, [files, git, changes]);

  const project = files.root.split(/[\\/]/).filter(Boolean).pop() || '';
  async function openFolder() {
    if (session.busy || files.opening) return;
    if (await files.openFolder()) {
      setPanel('files');
    }
  }

  if (checking || !account) {
    return (
      <section className="code-account-screen" aria-label="Code">
        <h1>Code workspace</h1>
        {checking ? (
          <p role="status">Checking your account…</p>
        ) : accountError ? (
          <>
            <p role="alert">{accountError}</p>
            <button className="secondary-button" onClick={retry}>
              Try again
            </button>
          </>
        ) : (
          <>
            <p>Sign in to access your coding tasks.</p>
            <button className="primary-button" onClick={onChat}>
              Go to Chat
            </button>
          </>
        )}
      </section>
    );
  }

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
        tasks={session.tasks}
        taskId={session.taskId}
        onOpenTask={session.openTask}
        ready={session.ready}
        awaiting={session.approvals.length > 0}
        onNewChat={session.reset}
        busy={session.busy || files.opening}
        onOpenFolder={() => void openFolder()}
      />
      <CodeChat
        project={project}
        branch={git.summary?.branch || ''}
        session={session}
        folderReady={session.ready && !files.opening}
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
          <div className="code-review-stack" hidden={!files.root}>
            <Changes changes={changes.changes} onReview={changes.review} onUndo={changes.undo} />
            <ReviewPane summary={git.summary} error={git.error} onRefresh={git.refresh} />
          </div>
        )}
      </section>
    </div>
  );
}
