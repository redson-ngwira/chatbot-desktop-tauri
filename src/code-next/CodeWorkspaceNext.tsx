import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CodeStoreProvider, useLayoutState, usePanel, useShellView } from './state/store';
import CodeShell from './shell/CodeShell';
import WorkspaceToolbar from './shell/WorkspaceToolbar';
import InspectorTabs from './shell/InspectorTabs';
import ActivityRail from './features/tasks/ActivityRail';
import Timeline from './features/conversation/Timeline';
import StepRow from './features/conversation/StepRow';
import { MarkdownContent } from '@workspace/chat-ui';
import { groupTurns, type Step } from './features/conversation/steps';
import ComposerNext from './features/conversation/ComposerNext';
import ApprovalCardNext from './features/conversation/ApprovalCardNext';
import FilesPaneNext from './features/files/FilesPaneNext';
import ReviewPaneNext from './features/review/ReviewPaneNext';
import WorktreePanelNext from './features/review/WorktreePanelNext';
import PullRequestPanelNext from './features/review/PullRequestPanelNext';
import TerminalPaneNext from './features/verification/TerminalPaneNext';
import BrowserPaneNext from './features/verification/BrowserPaneNext';
import TracePaneNext, { type TraceAction } from './features/verification/TracePaneNext';
import { useCodeAccountNext } from './features/session/useCodeAccountNext';
import { useLocalCodeProfileNext } from './features/session/useLocalCodeProfileNext';
import { useCodeSessionNext } from './features/session/useCodeSessionNext';
import { taskScope } from './features/session/storage';
import { useCodeFilesNext } from './features/files/useCodeFilesNext';
import { useCodeDocumentsNext } from './features/files/useCodeDocumentsNext';
import { useSavedProjectsNext } from './features/files/useSavedProjectsNext';
import { useProjectInstructionsNext } from './features/files/useProjectInstructionsNext';
import { useCodeChangesNext } from './features/review/useCodeChangesNext';
import { useCodeGitNext } from './features/review/useCodeGitNext';
import { useWorktreesNext } from './features/review/useWorktreesNext';
import { usePullRequestNext } from './features/review/usePullRequestNext';
import { noExecution, projectMatches } from './bridge/api';
import './styles/index.css';
import './shell-bridge.css';
import './styles/features.css';

/** Minimal project search (bridge-backed) — dedicated slice may replace this. */
function ProjectSearchNext({ root, directory, onOpen }: {
  root: string; directory: string; onOpen: (path: string, line: number) => void;
}) {
  const [draft, setDraft] = useState('');
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string>('');
  const [hits, setHits] = useState<{ path: string; line: number; excerpt: string }[]>([]);
  async function find() {
    const query = draft.trim();
    if (!root || !query || busy) return;
    setBusy(true);
    try {
      const result = await projectMatches({ projectRoot: root, directory: local ? directory : '', query });
      setHits(result.hits);
      setOutcome(`${result.hits.length} matches${result.limited ? ' (limit reached — narrow the search)' : ''}`);
    } catch (error) {
      setHits([]);
      setOutcome(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Search project source" style={{ padding: 'var(--cn-space-12)' }}>
      <h2>Search project source</h2>
      <form onSubmit={(e) => { e.preventDefault(); void find(); }} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="cn-input" type="search" aria-label="Search text" placeholder="Symbol or exact text"
          value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
        <button className="cn-btn" type="submit" disabled={busy || !root || !draft.trim()}>Find</button>
        {directory && (
          <label><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> In {directory}</label>
        )}
      </form>
      <p role="status">{busy ? 'Searching project…' : outcome}</p>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 4 }}>
        {hits.map((hit) => (
          <li key={`${hit.path}:${hit.line}`}>
            <button type="button" className="cn-btn cn-btn--ghost" onClick={() => onOpen(hit.path, hit.line)}>
              <strong>{hit.path}:{hit.line}</strong> <code>{hit.excerpt}</code>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function traceActions(steps: Step[]): TraceAction[] {
  const actions: TraceAction[] = [];
  for (const step of steps) {
    if (step.kind !== 'assistant') continue;
    for (const tool of step.tools) {
      actions.push({
        key: tool.key,
        name: tool.call.name,
        label: tool.label,
        kind: tool.kind === 'command' ? 'command' : tool.kind === 'edit' ? 'edit' : 'other',
        status: tool.status,
        durationMs: tool.durationMs,
        output: tool.result?.content,
        path: tool.path,
        arguments: tool.call.arguments,
      });
    }
  }
  return actions;
}

function WorkspaceInner({ visible, onChat }: { visible: boolean; onChat: () => void }) {
  const [error, setError] = useState('');
  const [localCode, setLocalCode] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  const [termVisited, setTermVisited] = useState(false);
  const [browserVisited, setBrowserVisited] = useState(false);
  const layout = useLayoutState();
  const { view, show } = useShellView();
  const { panel, setPanel } = usePanel();
  const reviewButton = useRef<HTMLButtonElement>(null);

  const connected = useCodeAccountNext(!localCode);
  const local = useLocalCodeProfileNext(localCode);
  const account = localCode ? local.account : connected.account;
  const accountId = account?.id ?? '';

  const files = useCodeFilesNext(accountId, setError);
  const scope = taskScope(accountId, files.root);
  const savedProjects = useSavedProjectsNext(accountId, files.root);

  const refreshRef = useRef<() => void>(() => undefined);
  const onChanged = useCallback(() => refreshRef.current(), []);
  const changedInEditor = useCallback(() => {
    refreshRef.current();
    setPanel('review');
    show('inspector');
    requestAnimationFrame(() => reviewButton.current?.focus());
  }, [show]);

  const session = useCodeSessionNext(
    scope, accountId, files.root, account?.models ?? [], !!account?.projectContext,
    account?.execution ?? noExecution, localCode, onChanged, setError,
  );
  const documents = useCodeDocumentsNext(files.root, files.activeTab, changedInEditor, files.selectedLine);
  const changes = useCodeChangesNext(scope, setError, onChanged);
  const git = useCodeGitNext(scope, accountId, files.root);
  const worktrees = useWorktreesNext(accountId, files.root, visible && panel === 'review', (root) => {
    void files.adoptRoot(root);
  });
  const pullRequest = usePullRequestNext(accountId, files.root);
  const instructions = useProjectInstructionsNext(
    scope, files.directory, !!account?.projectContext && session.includeInstructions,
  );

  useEffect(() => {
    refreshRef.current = () => {
      if (!files.root) return;
      files.refreshEntries(files.directory);
      documents.reload();
      instructions.refresh();
      git.refresh();
      changes.refresh();
    };
  }, [files, documents, instructions, git, changes]);

  useEffect(() => { if (panel === 'terminal') setTermVisited(true); }, [panel]);
  useEffect(() => { if (panel === 'browser') setBrowserVisited(true); }, [panel]);

  const steps = useMemo(() => groupTurns(session.messages), [session.messages]);
  const pendingChanges = changes.changes.filter((c) => !c.applied && !c.conflict).length;
  const project = files.root.split(/[\\/]/).filter(Boolean).pop() || '';
  const canSwitchFolder = !session.busy && !files.opening && !documents.staging && !changes.busy && !git.mutating;

  function showPanel(next: typeof panel) {
    show('inspector');
    setPanel(next);
  }
  function canChangeFolder() {
    if (!canSwitchFolder) return false;
    if (!documents.dirtyPaths.length) return true;
    setPanel('files');
    setError('Stage or discard your unsaved file edits before changing folders.');
    return false;
  }
  function openProjectFile(path: string, line?: number) {
    files.openFile(path, line);
    showPanel('files');
  }
  function switchProfile() {
    if (!canSwitchFolder || documents.dirtyPaths.length) return;
    setError('');
    setPanel('files');
    setLocalCode((v) => !v);
  }

  if (!account) {
    return (
      <section aria-label="Code" style={{ padding: 'var(--cn-space-20)', display: 'grid', gap: 'var(--cn-space-12)', placeItems: 'start' }}>
        <h1>Code workspace</h1>
        <button className="cn-btn" type="button" onClick={switchProfile}>Use Local Code</button>
        {connected.checking ? <p role="status">Checking your account…</p> : connected.error ? (
          <>
            <p role="alert">{connected.error}</p>
            <button className="cn-btn" type="button" onClick={connected.retry}>Try again</button>
          </>
        ) : (
          <>
            <p>Sign in to access your coding tasks.</p>
            <button className="cn-btn cn-btn--primary" type="button" onClick={onChat}>Go to Chat</button>
          </>
        )}
      </section>
    );
  }

  const approval = session.approvals[0];

  return (
    <CodeShell
      view={view}
      tasksOpen={layout.tasks}
      inspectorOpen={layout.inspector}
      inspectorWidth={layout.width}
      onInspectorResize={layout.resize}
      toolbar={
        <WorkspaceToolbar
          project={project}
          view={view}
          show={show}
          tasks={layout.tasks}
          inspector={layout.inspector}
          toggleTasks={layout.toggleTasks}
          toggleInspector={layout.toggleInspector}
        />
      }
      rail={
        <ActivityRail
          projects={(savedProjects?.projects ?? []).map((p) => ({ id: p.id, name: p.path.split(/[\\/]/).filter(Boolean).pop() ?? p.path, path: p.path }))}
          activeProjectId={(savedProjects?.projects ?? []).find((p) => p.path === files.root)?.id}
          tasks={session.tasks.map((t) => ({ id: t.id, title: t.title, status: t.pending ? ('awaiting-approval' as const) : undefined }))}
          activeTaskId={session.taskId}
          pendingApprovals={[
            ...(approval ? [{ id: approval.call.id, title: approval.prompt, taskId: session.taskId }] : []),
            ...(session.recovered ? [{ id: session.recovered.call.id, title: 'Recovered approval', taskId: session.taskId }] : []),
          ]}
          busy={!canSwitchFolder}
          loading={localCode && local.loading}
          error={localCode ? local.error : (savedProjects?.error ?? '')}
          onRetry={localCode ? local.refresh : undefined}
          onReopenProject={async (id) => { if (canChangeFolder() && await files.reopenProject(id)) { setPanel('files'); show('conversation'); } }}
          onOpenTask={(id) => { session.openTask(id); show('conversation'); }}
          onNewTask={() => { session.reset(); show('conversation'); }}
          onOpenFolder={() => { if (canChangeFolder()) void files.openFolder(); }}
        />
      }
      conversation={
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
          {error && (
            <div role="alert" className="cn-badge" style={{ margin: 'var(--cn-space-8)', display: 'flex', justifyContent: 'space-between' }}>
              <span>{error}</span>
              <button type="button" className="cn-btn cn-btn--ghost cn-btn--sm" aria-label="Dismiss error" onClick={() => setError('')}>×</button>
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
            <Timeline
              steps={steps}
              renderStep={(step) => (
                <StepRow
                  step={step}
                  onOpenFile={openProjectFile}
                  renderText={(text) => <MarkdownContent content={text} showSourceDetails={false} />}
                />
              )}
              emptyState={files.root ? (
                <p className="cn-pane-empty" role="status">Describe the change you want in this project.</p>
              ) : (
                <div className="cn-pane-empty">
                  <p>Choose the folder you want Code to read and work in.</p>
                  <button
                    type="button"
                    className="cn-btn"
                    disabled={files.opening}
                    onClick={() => { if (canChangeFolder()) void files.openFolder(); }}
                  >
                    {files.opening ? 'Opening folder…' : 'Open folder'}
                  </button>
                </div>
              )}
            />
            {session.streamingText && <pre aria-live="polite" style={{ whiteSpace: 'pre-wrap', padding: '0 var(--cn-space-12)' }}>{session.streamingText}</pre>}
            {session.plan && !session.plan.approved && (
              <div style={{ margin: 'var(--cn-space-12)' }}>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{session.plan.text}</pre>
                <button type="button" className="cn-btn cn-btn--primary" disabled={session.busy}
                  onClick={() => session.approvePlan(files.directory)}>Approve and build</button>
              </div>
            )}
          </div>
          {session.recovered && (
            <div style={{ margin: 'var(--cn-space-12)' }} role="alert">
              <p>An earlier approval was interrupted. The exact action was not executed.</p>
              <button type="button" className="cn-btn cn-btn--primary" onClick={session.approveRecovered}>Approve once and continue</button>{' '}
              <button type="button" className="cn-btn" onClick={session.dismissRecovered}>Discard approval</button>
            </div>
          )}
          {approval && (
            <ApprovalCardNext
              key={approval.call.id}
              request={approval}
              disabled={false}
              onDecide={(choice, reason) => session.respond(choice, reason)}
            />
          )}
          {files.root && (
          <ComposerNext
            header={
              <label>
                Model{' '}
                <select
                  className="cn-select"
                  aria-label="Model"
                  value={session.model}
                  disabled={session.busy || !session.modelReady}
                  onChange={(e) => session.setModel(e.target.value)}
                >
                  {session.model && !session.modelReady && (
                    <option value={session.model}>{session.model} (unavailable)</option>
                  )}
                  {session.models.map((m) => (
                    <option key={m.id} value={m.id}>{m.label || m.id}</option>
                  ))}
                </select>
              </label>
            }
            value={session.draft}
            onChange={session.setDraft}
            busy={session.busy}
            queuedText={session.queuedPrompt}
            onEditQueued={(text) => { session.setDraft(text); session.removeFollowUp(); }}
            onRemoveQueued={() => session.removeFollowUp()}
            approvalPending={!!approval}
            disabled={!session.ready}
            disabledReason="Open a project folder first."
            onSend={() => void session.send(files.directory)}
            onQueue={() => session.queueFollowUp()}
            onStop={session.stop}
            onAttachFile={(path) => session.attachFile(path)}
            mentionExcludedPaths={session.contextPaths}
            mode={session.mode}
            onModeChange={session.setMode}
            executionPermissions={session.permissions}
            onExecutionPermissionsChange={(p) => session.setPermissions(p)}
            placeholder={
              !files.root ? 'Open a folder to start coding…' :
              session.busy ? 'Agent is working — queue a follow-up or stop…' :
              'Describe the change… (@ to attach a project file)'
            }
          />
          )}
        </div>
      }
      inspector={
        <>
          <InspectorTabs panel={panel} onSelect={showPanel} pendingChanges={pendingChanges} reviewRef={reviewButton} />
          {panel === 'files' && (
            <FilesPaneNext
              entries={files.entries}
              tabs={files.tabs}
              activeTab={files.activeTab}
              document={documents.document}
              documents={documents}
              onOpenFile={openProjectFile}
              onCloseTab={files.closeTab}
              onOpenFolder={() => { if (canChangeFolder()) void files.openFolder(); }}
              directory={files.directory}
              root={files.root}
              filter={files.filter}
              onFilter={files.setFilter}
              onNavigate={files.navigate}
              selectedLine={files.selectedLine}
              treeLoading={files.opening}
              error={error || undefined}
              isDirty={(path) => documents.dirtyPaths.includes(path)}
              canOpenFolder={canSwitchFolder}
            />
          )}
          {panel === 'review' && (
            <div style={{ overflow: 'auto', minHeight: 0 }}>
              <ReviewPaneNext
                changes={changes.changes}
                workingTree={git.workingTree}
                staged={git.staged}
                gitError={git.gitError || undefined}
                notice={git.notice}
                onReview={(id, revision, approve) => void changes.review(id, revision, approve)}
                onUndo={(id) => void changes.undo(id)}
                onForget={(id) => void changes.forget(id)}
                onOpenFile={(path) => openProjectFile(path)}
                onGitAction={git.act}
                onRefresh={() => git.refresh()}
                busy={changes.busy || git.mutating}
                disabled={!canSwitchFolder || git.refreshing}
              />
              <WorktreePanelNext worktrees={worktrees} disabled={!canSwitchFolder} />
              {files.root && (
                <PullRequestPanelNext
                  controller={pullRequest}
                  disabled={!canSwitchFolder && !pullRequest.publishing}
                />
              )}
            </div>
          )}
          {panel === 'search' && (
            <ProjectSearchNext root={files.root} directory={files.directory} onOpen={openProjectFile} />
          )}
          {panel === 'checks' && (
            <TracePaneNext actions={traceActions(steps)} onOpenFile={openProjectFile} />
          )}
          {termVisited && (
            <div hidden={panel !== 'terminal'} style={{ display: panel === 'terminal' ? 'contents' : 'none' }}>
              <TerminalPaneNext
                key={scope}
                scope={scope}
                accountId={accountId}
                projectRoot={files.root}
                project={project}
                visible={panel === 'terminal' && layout.inspector}
              />
            </div>
          )}
          {browserVisited && (
            <div hidden={panel !== 'browser'}>
              <BrowserPaneNext
                key={scope}
                scope={scope}
                accountId={accountId}
                projectRoot={files.root}
                project={project}
                ready={!!scope}
                visible={panel === 'browser'}
              />
            </div>
          )}
        </>
      }
    />
  );
}

export default function CodeWorkspaceNext({
  visible = true,
  onChat,
  profile,
}: {
  visible?: boolean;
  onChat: () => void;
  profile?: string;
}) {
  return (
    <div className="cn-root" style={{ height: '100%' }}>
      <CodeStoreProvider profile={profile ?? 'default'}>
        <WorkspaceInner visible={visible} onChat={onChat} />
      </CodeStoreProvider>
    </div>
  );
}
