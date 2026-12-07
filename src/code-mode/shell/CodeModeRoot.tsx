// Composition root for the Code surface. Wiring only: F3a
// CodeStoreProvider + the one 15a surface-stack mount + WorkspaceFrame
// with REAL slots — TaskRail, CodeConversation (assembly in
// useShellSession.ts), InspectorPanes. F5 fixture panes render ONLY
// behind the explicit `fixtures` prop or host slot overrides.
// Theming mirrors the host Chat signal (documentElement[data-theme]):
// an absent attribute let the OS media query paint Code dark under
// light chrome — resolved by observing the host attribute.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CodeStoreProvider, useBanners, useCodeStoreActions, useKeymapOverrides, useLayout, useProfile, useReadiness, useSelection, type Banner, type KeymapOverrides, type LayoutPreference, type PreferenceAdapter, type PreferenceStorage, type SelectionState } from '../store/index.ts';
import { codeOpenFolder, codeRoot } from '../bridge/ports/projects.ts'; import type { AgentMode } from '../bridge/shapes/run.ts';
import type { EscapeContext, EscapeOutcome } from './keymap.ts';
import { isContextSectionVisible, solveConcession } from './RegionLayout.ts';
import { WorkspaceFrame } from './WorkspaceFrame.tsx'; import { SurfaceHost, SurfaceStackMount, ShellFixturePaneBody, fixtureInspectorPanes, type InspectorPaneDef } from './SurfaceHost.tsx';
import { useSurfaceStack } from './SurfaceStack.tsx'; import { ProfileSwitch } from './ProfileSwitch.tsx'; import { StatusStack } from './StatusStack.tsx';
import { InspectorPanes } from './InspectorPanes.tsx'; import { CodeConversation } from './CodeConversation.tsx';
import { useShellSession } from './useShellSession.ts';
import { TaskRail } from '../tasks/TaskRail.tsx';
import { ContextSection } from '../conversation/ContextUsage.tsx'; import { RunActivityLine } from '../conversation/RunActivityLine.tsx';
import type { TrayAttachment } from '../conversation/ComposeBox.tsx';
import type { SelectionScope } from '../files/DocumentView.tsx';
import { DEFAULT_CONTEXT_PANE_ID, EMPTY_REVEAL_STATE, INSPECTOR_TABS, contextUsageFromTask, evidenceFromTask, resolveCodeTheme, revealForPath, revealForSearchMatch, toolCallCount, type RevealState } from './compositionModel.ts';
import { CommandPaletteHost } from './CommandPaletteHost.tsx'; import { CommandPalette } from './CommandPalette.tsx';
import { KeyboardCheatsheet } from './KeyboardCheatsheet.tsx'; import { codeActionIntent } from './codeActionModel.ts'; import { ReviewPopout } from './ReviewPopout.tsx';

export const DEFAULT_FIXTURE_FOCUS_ID = 'code-composer-fixture';

export interface CodeModeRootProps {
  /** Account id (sole live profile, D-LOCAL=B) — store construction. */
  profile: string;
  /** Session/bridge account id; defaults to `profile` (host seam). */
  accountId?: string;
  /** Project root; undefined = resolve via bridge `code_root`. */
  root?: string | null;
  /** Render the F5 fixture panes instead of the real surfaces. */
  fixtures?: boolean;
  storage?: PreferenceStorage; adapter?: PreferenceAdapter; initialLayout?: LayoutPreference;
  initialKeymapOverrides?: KeymapOverrides; initialSelection?: Partial<SelectionState>; initialBanners?: readonly Banner[];
  theme?: 'light' | 'dark'; viewportWidth?: number; fallbackFocusId?: string; escapeContext?: () => EscapeContext;
  onEscapeOutcome?: (outcome: EscapeOutcome, surfaceId: string | null) => void;
  tasksSlot?: ReactNode; conversationSlot?: ReactNode; inspectorPanes?: readonly InspectorPaneDef[];
  switcherSlot?: ReactNode; contextSlot?: ReactNode; contextSection?: ReactNode; contextSectionPaneId?: string;
  runActivitySlot?: ReactNode; bannerStackNode?: ReactNode; onBannerAction?: (actionId: string) => void;
  commandPaletteNode?: ReactNode; paletteOpen?: boolean; onCommandPaletteOpen?: () => void;
  headerExtra?: ReactNode; profileLabel?: string; profileSeatLabel?: string; profileBlockers?: readonly string[];
  onProfileChange?: () => void; defaultInspectorPanelId?: string | null; modeFrozenLabel?: string;
  reviewPopOutAvailable?: boolean; onReviewPopOutRequest?: () => void;
  onReadinessRetry?: () => void; codeAction?: { actionId: string; sequence: number } | null; onExpandAllRequest?: () => void; onModeCycleRequest?: () => void; onModelCycleRequest?: () => void; onQuickOpenRequest?: () => void; onCodeActionUnhandled?: (actionId: string) => void; onKeymapOverridesChange?: (overrides: KeymapOverrides) => void; shortcutsOpen?: boolean; onShortcutsClose?: () => void;
}

/** Host-mirrored theme: explicit prop wins, then the host's resolved
 *  `documentElement[data-theme]`, then the OS media query. */
function useHostTheme(explicit?: 'light' | 'dark'): 'light' | 'dark' {
  const [hostTheme, setHostTheme] = useState<string | null>(() => (typeof document === 'undefined' ? null : (document.documentElement.dataset.theme ?? null)));
  const [prefersDark, setPrefersDark] = useState<boolean>(() => (typeof window === 'undefined' ? false : window.matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const element = document.documentElement; const sync = (): void => setHostTheme(element.dataset.theme ?? null);
    sync();
    const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(sync);
    observer?.observe(element, { attributes: true, attributeFilter: ['data-theme'] });
    const media = window.matchMedia('(prefers-color-scheme: dark)'); const onMedia = (): void => setPrefersDark(media.matches);
    media.addEventListener('change', onMedia);
    return () => { observer?.disconnect(); media.removeEventListener('change', onMedia); };
  }, []);
  return resolveCodeTheme({ explicit: explicit ?? null, hostTheme, prefersDark });
}

function FixtureConversationPane(props: { focusId: string }) {
  const surfaceStack = useSurfaceStack();
  const [draft, setDraft] = useState('Fixture draft — survives hide/show and task switches.');
  const { pushSurface, closeSurface } = surfaceStack;
  useEffect(() => { pushSurface({ id: 'fixture-composer', kind: 'composer' }); return () => closeSurface('fixture-composer'); }, [pushSurface, closeSurface]);
  return (<div className="cm-fixture-pane" data-fixture-pane="conversation">
    <p><strong>Conversation fixture pane</strong><span className="cm-fixture-tag">fixture — explicit only</span></p>
    <div className="cm-fixture-scroll">{Array.from({ length: 10 }, (_, i) => (<p key={i}>Fixture conversation line {i + 1} (scroll must survive).</p>))}</div>
    <label className="cm-fixture-form">Fixture composer
      <textarea id={props.focusId} className="cm-shell-textarea" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} /></label></div>);
}

function FixtureTasksPane() {
  return (<div className="cm-fixture-pane" data-fixture-pane="tasks">
    <p><strong>Tasks fixture rail</strong><span className="cm-fixture-tag">fixture — explicit only</span></p>
    <div className="cm-fixture-scroll" aria-label="Fixture tasks"><p>Fixture task one</p><p>Fixture task two</p></div></div>);
}

function useMeasuredWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => { const next = entries[0]?.contentRect.width; if (next !== undefined) setWidth(Math.round(next)); });
    observer.observe(element); return () => observer.disconnect();
  }, [ref]);
  return width;
}

const MODE_ORDER: readonly AgentMode[] = ['ask', 'plan', 'build'];

function ShellBody(props: CodeModeRootProps) {
  const layout = useLayout(); const actions = useCodeStoreActions(); const selection = useSelection();
  const banners = useBanners(); const readiness = useReadiness();
  const profile = useProfile(); const keymapOverrides = useKeymapOverrides();
  const theme = useHostTheme(props.theme);
  const fixtures = props.fixtures === true; const accountId = props.accountId ?? props.profile;
  const [root, setRoot] = useState<string | null | undefined>(props.root);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false); const [paletteInternal, setPaletteInternal] = useState(false);
  const [expandAll, setExpandAll] = useState(false); const [quickOpen, setQuickOpen] = useState(false);
  const [revealState, setRevealState] = useState<RevealState>(EMPTY_REVEAL_STATE);
  const [attachments, setAttachments] = useState<TrayAttachment[]>([]);
  const [composerInsert, setComposerInsert] = useState<{ text: string; nonce: number } | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const [draftMode, setDraftMode] = useState<AgentMode>('build'); const [draftModelId, setDraftModelId] = useState<string | null>(null);
  const signalSeq = useRef(0); const wrapRef = useRef<HTMLDivElement>(null); const measuredWidth = useMeasuredWidth(wrapRef);

  useEffect(() => {
    if (fixtures || props.root !== undefined) return;
    let cancelled = false;
    void codeRoot({ account: accountId }).then((r) => { if (!cancelled) setRoot(r); }).catch(() => { if (!cancelled) setRoot(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixtures, accountId]);

  const session = useShellSession({ accountId, root: fixtures ? undefined : root });
  useEffect(() => {
    if (selection.activeTaskId === null && session.activeTaskId !== null) actions.setActiveTask(session.activeTaskId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.activeTaskId]);

  const activeTask = session.tasks.find((t) => t.id === (selection.activeTaskId ?? session.activeTaskId)) ?? null;
  const evidence = useMemo(() => evidenceFromTask(activeTask), [activeTask]);

  const openFolder = (): void => {
    void codeOpenFolder({ account: accountId })
      .then((info) => { if (info !== null) { setRoot(info.path); setFolderError(null); } })
      .catch((cause: unknown) => setFolderError(cause instanceof Error && cause.message !== '' ? cause.message : 'Could not open the project folder.'));
  };
  const selectTask = (taskId: string): void => { actions.setActiveTask(taskId); session.setActiveTask(taskId); };
  const handleNewTask = (): void => {
    if (root === null || root === undefined) { openFolder(); return; }
    void session.createTask().then((id) => { if (id !== null) selectTask(id); });
  };
  const openFile = (path: string, line?: number | null): void => {
    setRevealState((prev) => (line !== null && line !== undefined ? revealForSearchMatch(prev, { path, line }) : revealForPath(prev, path, { preview: true })));
    actions.setPanel('files'); actions.showView('inspector');
  };
  const insertComposer = (text: string): void => { setComposerInsert((prev) => ({ text, nonce: (prev?.nonce ?? 0) + 1 })); };
  const queueHunkComment = (message: string): void => {
    if (activeTask !== null) void session.queuePrompt(activeTask.id, message, 'queue'); else insertComposer(message);
  };

  const toggleInspector = (open: boolean) => {
    if (open) actions.showView('inspector'); else { actions.patchLayout({ inspector: false }); if (selection.view === 'inspector') actions.setView('conversation'); }
  };
  const toggleTasks = (open: boolean) => {
    if (open) actions.showView('tasks'); else { actions.patchLayout({ tasks: false }); if (selection.view === 'tasks') actions.setView('conversation'); }
  };

  const contextVisible = isContextSectionVisible(solveConcession({
    viewportWidth: props.viewportWidth ?? measuredWidth, storedWidth: layout.width, inspectorOpen: layout.inspector, tasksOpen: layout.tasks,
  }));

  const reviewFixture = (
    <ReviewPopout available={props.reviewPopOutAvailable} open={reviewOpen} onOpenChange={setReviewOpen} onRequestPopOut={props.onReviewPopOutRequest}>
      <ShellFixturePaneBody title="Review fixture pane" detail="Explicit fixtures mode only — real Review surfaces mount by default." />
    </ReviewPopout>
  );
  const panes = props.inspectorPanes ?? fixtureInspectorPanes(reviewFixture);
  const useRealPanes = !fixtures && props.inspectorPanes === undefined;
  const paneIds = useRealPanes ? INSPECTOR_TABS.map((t) => t.id) : panes.map((p) => p.id);

  const cycleMode = (): void => {
    const current = activeTask?.mode ?? draftMode; const next = MODE_ORDER[(MODE_ORDER.indexOf(current) + 1) % MODE_ORDER.length] as AgentMode;
    if (activeTask !== null) void session.updateTask(activeTask.id, { mode: next }); else setDraftMode(next);
  };
  const cycleModel = (): void => {
    const available = session.models.filter((m) => m.unavailableReason === undefined);
    if (available.length === 0) return;
    const currentId = activeTask?.modelId ?? draftModelId ?? session.defaultModelId;
    const at = available.findIndex((m) => m.id === currentId);
    const next = available[(at + 1) % available.length] as (typeof available)[number];
    if (activeTask !== null) void session.updateTask(activeTask.id, { modelId: next.id }); else setDraftModelId(next.id);
  };

  const dispatchLocal = (actionId: string): void => {
    const intent = codeActionIntent(actionId);
    if (intent.kind === 'pane-tab') { const paneId = paneIds[intent.index]; if (paneId !== undefined) { actions.setPanel(paneId); actions.showView('inspector'); } }
    else if (intent.kind === 'palette') { setPaletteInternal(true); props.onCommandPaletteOpen?.(); }
    else if (intent.kind === 'quick-open') { setQuickOpen(true); props.onQuickOpenRequest?.(); }
    else if (intent.kind === 'expand-all') { setExpandAll((v) => !v); props.onExpandAllRequest?.(); }
    else if (intent.kind === 'mode-cycle') { cycleMode(); props.onModeCycleRequest?.(); }
    else if (intent.kind === 'model-cycle') { cycleModel(); props.onModelCycleRequest?.(); }
    else if (intent.kind === 'unhandled') props.onCodeActionUnhandled?.(actionId);
  };
  useEffect(() => { const s = props.codeAction; if (s !== null && s !== undefined && s.sequence !== signalSeq.current) { signalSeq.current = s.sequence; dispatchLocal(s.actionId); } }, [props.codeAction]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { props.onKeymapOverridesChange?.(keymapOverrides); }, [keymapOverrides]); // eslint-disable-next-line react-hooks/exhaustive-deps
  const applyKeymapOverrides = (next: KeymapOverrides): void => { for (const id of Object.keys(keymapOverrides)) if (!(id in next)) actions.removeKeymapOverride(id); for (const [id, chord] of Object.entries(next)) if (keymapOverrides[id] !== chord) actions.setKeymapOverride(id, chord); };

  const readinessNotice = readiness.status === 'pending' ? (
    <p className="cm-readiness" role="status">Checking your account…</p>
  ) : readiness.status === 'failed' ? (
    <div role="alert" className="cm-readiness--failed"><p>{readiness.error?.message ?? 'Code session failed to start.'}{readiness.error ? ` (${readiness.error.code})` : null}</p>
      {props.onReadinessRetry ? <button type="button" className="cm-btn" onClick={props.onReadinessRetry}>Try again</button> : null}</div>
  ) : null;
  const sessionNotices = fixtures ? [] : session.notices;
  const notice = (readinessNotice !== null || folderError !== null || sessionNotices.length > 0) ? (
    <>{readinessNotice}
      {folderError !== null ? <p role="alert">{folderError}</p> : null}
      {sessionNotices.map((message, i) => <p key={`${i}-${message}`} role="status">{message}</p>)}
    </>
  ) : null;

  const defaultContextSection = activeTask !== null ? (
    <ContextSection usage={contextUsageFromTask(activeTask)} {...(root !== null && root !== undefined ? { environment: root } : {})} changesCount={toolCallCount(activeTask)} />
  ) : undefined;

  const inspectorNode = useRealPanes ? (
    <InspectorPanes
      account={accountId} root={root ?? null} reveal={revealState.reveal} quickOpenOpen={quickOpen} onQuickOpenChange={setQuickOpen}
      onOpenFolder={openFolder} onOpenFile={openFile}
      onSelectionToComposer={(scope: SelectionScope) => insertComposer(scope.scopeText)} onComposerInsert={insertComposer}
      onPickAttachment={(chip) => setAttachments((prev) => [...prev, { id: chip.id, label: chip.label, detail: chip.detail, provenance: chip.provenance }])}
      onQueueHunkComment={queueHunkComment} busy={session.busyTaskId !== null} editorDirty={editorDirty} evidence={evidence}
      onSwitchedWorktree={(nextRoot) => setRoot(nextRoot)} reviewPopOutAvailable={props.reviewPopOutAvailable}
      onReviewPopOutRequest={props.onReviewPopOutRequest} onEditorDirtyChange={setEditorDirty}
      activeId={selection.panel} onActiveChange={actions.setPanel} onClose={() => toggleInspector(false)}
      {...(contextVisible ? { contextSection: props.contextSection ?? defaultContextSection } : {})}
      contextSectionPaneId={props.contextSectionPaneId ?? DEFAULT_CONTEXT_PANE_ID}
    />
  ) : (
    <SurfaceHost panes={panes} activeId={selection.panel} onActiveChange={actions.setPanel} onClose={() => toggleInspector(false)}
      contextSection={contextVisible ? props.contextSection : undefined}
      contextSectionPaneId={props.contextSectionPaneId ?? panes.find((pane) => pane.label === 'Trace')?.id} />
  );

  const tasksNode = props.tasksSlot ?? (fixtures ? <FixtureTasksPane /> : (
    <TaskRail
      tasks={session.tasks} activeTaskId={selection.activeTaskId ?? session.activeTaskId} queryContent={session.queryContent}
      onOpenTask={selectTask} onNewTask={handleNewTask} onJumpToDecision={(taskId) => selectTask(taskId)}
      onRenameTask={(id, title) => session.updateTask(id, { title })} onSetArchived={(id, archived) => session.updateTask(id, { archived })}
      onSetFavorite={(id, favorite) => session.updateTask(id, { favorite })}
      onDeleteTask={async (id) => { const ok = await session.deleteTask(id); if (ok) actions.taskRemoved(id); return ok; }}
      onSaveGoal={async (id, text) => { const ok = await session.updateTask(id, { goal: text }); return ok ? true : { ok: false, error: 'Saving the goal failed.' }; }}
    />
  ));

  const conversationNode = props.conversationSlot ?? (fixtures ? (
    <FixtureConversationPane focusId={props.fallbackFocusId ?? DEFAULT_FIXTURE_FOCUS_ID} />
  ) : (
    <CodeConversation
      session={session} activeTaskId={selection.activeTaskId} attachments={attachments} onAttachmentsChange={setAttachments}
      expandAll={expandAll} onExpandAllChange={setExpandAll} onOpenFile={(path) => openFile(path)} onOpenFolder={openFolder}
      defaultMode={draftMode} defaultModelId={draftModelId} onDefaultModeChange={setDraftMode} onDefaultModelChange={setDraftModelId}
      composerInsert={composerInsert}
    />
  ));

  return (
    <div ref={wrapRef} style={{ height: '100%', minWidth: 0 }}>{props.shortcutsOpen === true ? <KeyboardCheatsheet surface="code" keymapOverrides={keymapOverrides} onClose={props.onShortcutsClose} onKeymapOverridesChange={applyKeymapOverrides} /> : null}
      <WorkspaceFrame
        layout={layout} theme={theme} viewportWidth={props.viewportWidth} activeTaskId={selection.activeTaskId} view={selection.view}
        onViewChange={(view) => (view === 'conversation' ? actions.setView(view) : actions.showView(view))}
        onLayoutPatch={actions.patchLayout} onToggleInspector={toggleInspector} onToggleTasks={toggleTasks}
        tasks={tasksNode} conversation={conversationNode} inspector={inspectorNode}
        header={(
          <>
            <ProfileSwitch profileLabel={props.profileLabel ?? profile} seatLabel={props.profileSeatLabel} blockers={props.profileBlockers} modeFrozenLabel={props.modeFrozenLabel}
              onProfileChange={props.onProfileChange ? () => { props.onProfileChange?.(); actions.setPanel(props.defaultInspectorPanelId ?? null); } : undefined} />
            <CommandPaletteHost onOpen={() => { setPaletteInternal(true); props.onCommandPaletteOpen?.(); }}
              open={props.paletteOpen ?? paletteInternal} palette={props.commandPaletteNode ?? <CommandPalette keymapOverrides={keymapOverrides} onExecute={(actionId) => dispatchLocal(actionId)} onClose={() => setPaletteInternal(false)} />} />
            {props.headerExtra}
          </>
        )}
        notice={notice}
        statusSlot={(<StatusStack banners={banners} onDismiss={actions.dismissBanner} onAction={(actionId) => props.onBannerAction?.(actionId)}>{props.bannerStackNode}</StatusStack>)}
        switcherSlot={props.switcherSlot} contextSlot={props.contextSlot}
        runActivitySlot={props.runActivitySlot ?? (fixtures ? undefined : (
          <RunActivityLine busy={session.busyTaskId !== null} approvalsPending={session.livePendingApproval !== null ? 1 : 0}
            {...(session.runStartedAtMs !== null ? { startedAtMs: session.runStartedAtMs } : {})}
            {...(session.lastOutputAtMs !== null ? { lastOutputAtMs: session.lastOutputAtMs } : {})}
            {...(session.liveText !== '' ? { liveToolSummary: 'Working' } : {})} />
        ))}
      />
    </div>
  );
}

export function CodeModeRoot(props: CodeModeRootProps) {
  return (
    <CodeStoreProvider profile={props.profile} storage={props.storage} adapter={props.adapter} initialLayout={props.initialLayout}
      initialKeymapOverrides={props.initialKeymapOverrides} initialSelection={props.initialSelection} initialBanners={props.initialBanners}>
      <SurfaceStackMount fallbackFocusId={props.fallbackFocusId ?? DEFAULT_FIXTURE_FOCUS_ID} escapeContext={props.escapeContext} onEscapeOutcome={props.onEscapeOutcome}>
        <ShellBody {...props} />
      </SurfaceStackMount>
    </CodeStoreProvider>
  );
}
