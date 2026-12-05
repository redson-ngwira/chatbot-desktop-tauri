import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import BrowserPane from './components/BrowserPane';
import TracePane from './components/TracePane';
import ProjectSearch from './components/ProjectSearch';
import { noExecution } from './executionCapabilities';
import CodeChat from './components/CodeChat';
import CodeSidebar from './components/CodeSidebar';
import FilesPane from './components/FilesPane';
import ReviewPane from './components/ReviewPane';
import TerminalPane from './components/TerminalPane';
import Changes from './components/Changes';
import PullRequestPanel from './components/PullRequestPanel';
import { usePullRequest } from './hooks/usePullRequest';
import WorktreePanel from './components/WorktreePanel';
import { useWorktrees, type WorktreeAction } from './hooks/useWorktrees';
import { useLocalCodeProfile } from './hooks/useLocalCodeProfile';
import { useCodeAccount } from './hooks/useCodeAccount';
import { taskScope } from './taskHistory';
import { useCodeChanges } from './hooks/useCodeChanges';
import { useCodeDocuments } from './hooks/useCodeDocuments';
import { useCodeFiles } from './hooks/useCodeFiles';
import { useCodeGit } from './hooks/useCodeGit';
import { useProjectPreview } from './hooks/useProjectPreview';
import { useProjectInstructions } from './hooks/useProjectInstructions';
import { useCodeSession } from './hooks/useCodeSession';
import { useSavedProjects } from './hooks/useSavedProjects';
import { taskActivity } from './taskActivity';
import InspectorDivider from './shell/InspectorDivider';
import InspectorTabs from './shell/InspectorTabs';
import WorkspaceToolbar from './shell/WorkspaceToolbar';
import { useWorkspaceLayout, type Panel } from './shell/workspaceLayout';
import './styles/index.css';

export default function CodeWorkspace({
  visible,
  onChat,
}: {
  visible: boolean;
  onChat: () => void;
}) {
  const [error, setError] = useState('');
  const [localCode, setLocalCode] = useState(false);
  const [panel, setPanel] = useState<Panel>('files');
  const reviewButton = useRef<HTMLButtonElement>(null);
  const refreshRef = useRef<() => void>(() => undefined);
  const onError = useCallback((value: string) => setError(value), []);
  const onChanged = useCallback(() => refreshRef.current(), []);

  const connected = useCodeAccount(visible && !localCode);
  const local = useLocalCodeProfile(localCode);
  const account = localCode ? local.account : connected.account;
  const { checking, error: accountError, retry } = connected;
  const accountId = account?.id ?? '';
  const layout = useWorkspaceLayout(accountId);
  const files = useCodeFiles(accountId, onError);
  const savedProjects = useSavedProjects(accountId, files.root);
  const scope = taskScope(accountId, files.root);
  const git = useCodeGit(scope, accountId, files.root);
  const pullRequest = usePullRequest(accountId, files.root);
  const worktrees = useWorktrees(accountId, files.root, visible && panel === 'review');
  const preview = useProjectPreview(scope, accountId, files.root);
  const changes = useCodeChanges(scope, onError, onChanged);
  const session = useCodeSession(
    scope,
    accountId,
    files.root,
    account?.models ?? [],
    !!account?.projectContext,
    account?.execution ?? noExecution,
    localCode,
    onChanged,
    onError,
  );
  const steps = useMemo(() => taskActivity(session.messages), [session.messages]);
  const pendingChanges = changes.changes.filter((edit) => !edit.applied && !edit.conflict).length;

  function showPanel(next: Panel) {
    layout.show('inspector');
    setPanel(next);
  }

  const instructions = useProjectInstructions(
    scope,
    files.directory,
    !!account?.projectContext && session.includeInstructions,
  );

  function changedInEditor() {
    changes.refresh();
    showPanel('review');
    requestAnimationFrame(() => reviewButton.current?.focus());
  }

  const documents = useCodeDocuments(scope, files.activeTab, changedInEditor, files.selectedLine);
  const canSwitchFolder =
    !session.busy && !files.opening && !documents.staging && !changes.busy && !preview.opening && !git.mutating && !pullRequest.publishing;
  function openProjectFile(path: string, line?: number) {
    files.openFile(path, line);
    showPanel('files');
  }

  useEffect(() => {
    refreshRef.current = () => {
      if (!files.root) return;
      files.refreshEntries(files.directory);
      documents.reload();
      instructions.refresh();
      git.refresh();
      changes.refresh();
    };
  }, [files, git, changes, documents.reload, instructions.refresh]);

  useEffect(() => {
    if (!visible) return;
    const openSearch = () => {
      layout.show('inspector');
      setPanel('search');
    };
    function switchTerminal(event: KeyboardEvent) {
      if (
        !event.defaultPrevented &&
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.key === '`'
      ) {
        event.preventDefault();
        event.stopPropagation();
        showPanel(panel === 'terminal' && layout.inspector ? 'files' : 'terminal');
      }
    }
    window.addEventListener('keydown', switchTerminal, true);
    window.addEventListener('redchats:code-search', openSearch);
    window.addEventListener('redchats:code-toggle-tasks', layout.toggleTasks);
    return () => {
      window.removeEventListener('keydown', switchTerminal, true);
      window.removeEventListener('redchats:code-search', openSearch);
      window.removeEventListener('redchats:code-toggle-tasks', layout.toggleTasks);
    };
  }, [visible, panel, layout.inspector, layout.show, layout.toggleTasks]);

  const project = files.root.split(/[\\/]/).filter(Boolean).pop() || '';
  function canChangeFolder() {
    if (!canSwitchFolder) return false;
    if (!documents.dirtyPaths.length) return true;
    setPanel('files');
    setError('Stage or discard your unsaved file edits before changing folders.');
    return false;
  }

  async function openFolder() {
    if (canChangeFolder() && await files.openFolder()) setPanel('files');
  }

  async function switchWorktree(action: WorktreeAction) {
    return canChangeFolder() && await files.switchWorktree(action);
  }

  function switchProfile() {
    if (!canSwitchFolder || documents.dirtyPaths.length) return;
    onError('');
    setPanel('files');
    setLocalCode((active) => !active);
  }

  if (!account) {
    return (
      <section className="code-account-screen" aria-label="Code">
        <h1>Code workspace</h1>
        <button className="secondary-button" type="button" onClick={switchProfile}>
          Use Local Code
        </button>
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
    <div className="code-workspace" data-view={layout.view} data-tasks={layout.tasks} data-inspector={layout.inspector}
      style={{ '--inspector-width': `${layout.width}px` } as CSSProperties}>
      <WorkspaceToolbar project={project} view={layout.view} show={layout.show} tasks={layout.tasks} inspector={layout.inspector}
        toggleTasks={layout.toggleTasks} toggleInspector={layout.toggleInspector} />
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
        projectRoot={files.root}
        projects={savedProjects?.projects ?? []}
        projectError={savedProjects?.error}
        onReopenProject={async (id) => {
          if (canChangeFolder() && await files.reopenProject(id)) {
            setPanel('files');
            layout.show('conversation');
          }
        }}
        local={localCode}
        modelLoading={localCode && local.loading}
        modelError={localCode ? local.error : ''}
        onRefreshModels={local.refresh}
        onSwitchProfile={switchProfile}
        canSwitchProfile={canSwitchFolder && documents.dirtyPaths.length === 0}
        tasks={session.tasks}
        taskId={session.taskId}
        onOpenTask={(id) => { session.openTask(id); layout.show('conversation'); }}
        ready={session.ready}
        awaiting={session.approvals.length > 0}
        onNewChat={() => { session.reset(); layout.show('conversation'); }}
        busy={!canSwitchFolder}
        onOpenFolder={() => void openFolder()}
      />
      <CodeChat
        project={project}
        branch={git.summary?.branch || ''}
        session={session}
        execution={account.execution}
        directory={files.directory}
        instructions={instructions}
        supportsContext={account.projectContext}
        onOpenFile={openProjectFile}
        steps={steps}
        pendingChanges={pendingChanges}
        onReview={() => showPanel('review')}
        folderReady={session.ready && !files.opening && !documents.staging && !git.mutating && !pullRequest.publishing}
      />
      <InspectorDivider width={layout.width} onResize={layout.resize} />
      <section id="code-project-inspector" className="code-right" aria-label="Project tools">
        <InspectorTabs panel={panel} pending={pendingChanges} reviewRef={reviewButton} onSelect={showPanel} />
        {panel === 'files' ? (
          <FilesPane
            files={files}
            documents={documents}
            onAttachFile={session.attachFile}
            attached={session.contextPaths.includes(files.activeTab)}
            canAttach={
              account.projectContext &&
              session.ready &&
              !session.busy &&
              session.contextPaths.length < 4
            }
            onOpenFolder={() => void openFolder()}
            canOpenFolder={canSwitchFolder}
          />
        ) : panel === 'review' ? (
          <div className="code-review-stack" hidden={!files.root}>
            <Changes
              changes={changes.changes}
              onReview={changes.review}
              onUndo={changes.undo}
              onForget={changes.forget}
              onOpenFile={openProjectFile}
              disabled={files.opening || documents.staging || changes.busy}
            />
            <WorktreePanel key={scope} worktrees={worktrees} disabled={!canSwitchFolder}
              onSwitch={switchWorktree} />
            {git.summary?.branch && <PullRequestPanel key={scope}
              controller={pullRequest} disabled={!canSwitchFolder && !pullRequest.publishing} />}
            <ReviewPane
              key={scope}
              disabled={!canSwitchFolder || git.refreshing}
              notice={git.notice}
              onAction={git.act}
              summary={git.summary}
              error={git.error}
              onRefresh={git.refresh}
              onOpenFile={openProjectFile}
              view={git.view}
              onView={git.setView}
            />
          </div>
        ) : null}
        {panel === 'browser' && (
          <BrowserPane preview={preview} project={project} ready={!!scope} />
        )}
        {panel === 'checks' && <TracePane key={session.taskId} actions={steps.flatMap((step) => step.actions)}
          live={session.liveTool} restoredId={session.recovered?.call.id} onOpenFile={openProjectFile} />}
        {panel === 'search' && <ProjectSearch key={scope} root={files.root} directory={files.directory} onOpen={openProjectFile} />}
        <TerminalPane
          key={scope}
          scope={scope}
          projectRoot={files.root}
          accountId={accountId}
          project={project}
          visible={panel === 'terminal' && layout.inspector}
        />
      </section>
    </div>
  );
}
