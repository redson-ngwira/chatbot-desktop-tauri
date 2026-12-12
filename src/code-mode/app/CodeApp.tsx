import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createDefaultDataSourceOnce, type CodeDataSource, type TauriDataSource } from './tauriDataSource.ts';
import Composer, { type ComposerSendContext } from '../composer/Composer.tsx';
import { augmentSendText, workspaceContextFiles, sendableAttachmentIds, withContextChip, withoutContextChip, type ComposerMode, type ContextChip } from '../composer/composerLogic.ts';
import { planBuildSource, type PlanBuildKind, type PlanBuildSource } from '../chat/planBuild.ts';
import { resolvePlanHandoff } from './planHandoff.ts';
import { useMentionFiles } from '../composer/useMentionFiles.ts';
import SettingsShell, { useSessionUserLabel } from '../settings/page/SettingsShell.tsx';
import { configureWorkspaceAccount } from './workspaceRoot.ts';
import MarketplacePage from '../settings/marketplace/MarketplacePage.tsx';
import ChatSurface from './ChatSurface.tsx';
import type { TurnReview } from '../chat/turnChanges.ts';
import { sendBrowserAnnotations } from './sendBrowserAnnotations.ts';
import { useChatSplits } from './useChatSplits.tsx';
import { useHostTheme } from './useHostTheme.ts';
import type { PaneKind } from '../panes/paneModel.ts';
import type { CustomizeTab } from '../settings/customizeData.ts';
import PanesHost, { chipFromSelection, type PanesHostProps } from './PanesHost.tsx';
import Appbar from './Appbar.tsx';
import AutomationsPane from './automations.tsx';
import { sendWithAutoCreate, type CodeSendOptions } from './sendTarget.ts';
import { canGoBack, canGoForward, initialHistory, navBack, navForward, navPush, navRemove } from './historyModel.ts';
import type { SessionItem } from './data.ts';
import DeleteSessionDialog from './DeleteSessionDialog.tsx';
import BrowserActionApproval from './BrowserActionApproval.tsx';
import { AGENT_TURN_NOTICE, type AgentTurnNotice } from './agentWire.ts';
import { useDevPreview } from './useDevPreview.ts';
import Sidebar, { type SidebarView } from '../sidebar/Sidebar.tsx';
import CustomizePage from '../settings/CustomizePage.tsx';
import './theme/tokens.css';
import { readSessionPane, saveSessionPane } from './sessionPaneStorage.ts';
import { PaneSplitResize, SidebarResize, usePaneSplitWidth, useSidebarWidth } from './SidebarResize.tsx';
import './CodeApp.css';

export interface CodeAppProps {
  /** Data source; defaults to the shared Tauri-or-mock source (tauriDataSource.ts). */
  data?: CodeDataSource;
  /** Host account id pass-through (account capture lives in HostApp). */
  accountId?: string | null;
  /** Right-pane slot for the panes sibling (rendered only when provided). */
  panes?: ReactNode;
  /** Center chat slot for the chat sibling; a minimal stub renders otherwise. */
  chat?: ReactNode;
  /** Alias for `panes` when the coordinator mounts panes as children. */
  children?: ReactNode;
}

export default function CodeApp({ data: dataProp, accountId, panes, chat, children }: CodeAppProps) {
  const data = useMemo(() => dataProp ?? createDefaultDataSourceOnce(), [dataProp]);
  // Approval/editor seams exist only on the Tauri source (mock lacks them).
  const tauriData = data as TauriDataSource;
  const clearSessionPermissions = tauriData.clearSessionPermissions;
  const [view, setView] = useState<SidebarView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarSize = useSidebarWidth();
  const paneSplit = usePaneSplitWidth();
  const [filterOpen, setFilterOpen] = useState(false);
  const theme = useHostTheme();
  const [sessions, setSessions] = useState(() => data.sessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => data.sessions()[0]?.id ?? null);
  const [, setVersion] = useState(0);
  const [permissionNotice, setPermissionNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [turnNotice, setTurnNotice] = useState<AgentTurnNotice | null>(null);
  useEffect(() => {
    const onNotice = (event: Event) => {
      const notice = (event as CustomEvent<AgentTurnNotice>).detail;
      if (!notice || (notice.sessionId === activeSessionId && view === 'chat' && document.hasFocus())) return;
      data.setUnread(notice.sessionId, true);
      refreshFromSource();
      setTurnNotice(notice);
    };
    window.addEventListener(AGENT_TURN_NOTICE, onNotice);
    return () => window.removeEventListener(AGENT_TURN_NOTICE, onNotice);
  }, [activeSessionId, data, view]);
  const planBuilding = activeSessionId !== null ? data.isSending?.(activeSessionId) : undefined;
  useEffect(() => { // Tauri source hydrates async; refresh once settled.
    const onChanged = (): void => {
      refreshFromSource();
      setActiveSessionId((cur) => data.sessions().some((s) => s.id === cur) ? cur : data.sessions()[0]?.id ?? null);
    };
    window.addEventListener('redchats-agent-data-changed', onChanged);
    if ('ready' in data) void (data as { ready(): Promise<void> }).ready().then(onChanged);
    return () => window.removeEventListener('redchats-agent-data-changed', onChanged);
  }, [data]);
  useEffect(() => { configureWorkspaceAccount(accountId); }, [accountId]);
  useEffect(() => { // A suspended approval must resurface when its session opens.
    if (activeSessionId) void tauriData.fetchPendingApproval?.(activeSessionId);
  }, [activeSessionId, tauriData]);
  const userName = useSessionUserLabel();
  const [nav, setNav] = useState(() => initialHistory(data.sessions()[0]?.id ?? null));
  const [mainChips, setMainChips] = useState<ContextChip[]>([]);
  const [paneVisibility, setPaneVisibility] = useState<Record<string, boolean>>({});
  const paneKey = activeSessionId ?? 'pending-no-session';
  const panesOpen = paneVisibility[paneKey] ?? readSessionPane(accountId, paneKey).open ?? false;
  function setPanesOpen(open: boolean, session = paneKey): void {
    setPaneVisibility((previous) => ({ ...previous, [session]: open }));
    saveSessionPane(accountId, session, { open });
  }
  useEffect(() => {
    if (panesOpen) setPaneVisibility((current) => current[paneKey] ? current : { ...current, [paneKey]: true });
  }, [paneKey, panesOpen]);
  const [turnReview, setTurnReview] = useState<{ sessionId: string | null; review: TurnReview } | null>(null);
  const [canvasDemo, setCanvasDemo] = useState(false);
  const [paneSignal, setPaneSignal] = useState<PanesHostProps['activateSignal']>(null);
  const [customizeTabHint, setCustomizeTabHint] = useState<CustomizeTab>('Rules');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sessionToDelete, setSessionToDelete] = useState<SessionItem>();
  const splits = useChatSplits({
    data,
    sessions,
    initialSessionId: data.sessions()[0]?.id ?? null,
    onSessionCreated: (id) => { setActiveSessionId(id); setNav((n) => navPush(n, id)); },
    onBeforeSplit: () => setPanesOpen(false),
    onArchiveShortcut: () => requestDelete(activeSessionId),
    onOpenCanvas: (file) => file ? openPane('canvas', file) : openCanvasDemo(),
    onOpenBrowser: (url) => openPane('browser', url),
    shortcutsEnabled: editingId === null && !sessionToDelete,
  });
  const { assignFocused, openSplit, forgetSession } = splits;
  const [composerSeed, setComposerSeed] = useState<{ text: string; mode: ComposerMode; nonce: number }>({ text: '', mode: 'code', nonce: 0 });

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSessionId !== null ? data.messages(activeSessionId) : [];
  const latestPlan = [...messages].reverse().find((message) => message.kind === 'plan');
  // A mid-turn switch_mode approval flips the composer to Plan for
  // the next send (the running turn already switched host-side).
  // Historical settled cards on load do not flip it.
  const seenSwitchRef = useRef<string | null>(null);
  useEffect(() => {
    const switched = [...messages].reverse()
      .find((message) => message.kind === 'mode-switch' && message.state === 'switched');
    if (!switched || seenSwitchRef.current === switched.id) return;
    const transition = seenSwitchRef.current !== null;
    seenSwitchRef.current = switched.id;
    if (transition) {
      setComposerSeed((seed) => ({ ...seed, mode: 'plan', nonce: seed.nonce + 1 }));
    }
  }, [messages]);
  const mentionFiles = useMentionFiles();
  const devServer = useDevPreview(activeSessionId, (preview) => {
    setView('chat');
    openPane('browser', preview.url);
  });
  const paneIds = new Set(Object.keys(paneVisibility));
  if (panesOpen) paneIds.add(paneKey);
  const externalPane = panes ?? children;
  const hasPane = externalPane != null || panesOpen;
  function renderSessionPane(id: string) {
    const visible = id === paneKey && panesOpen;
    const session = sessions.find((item) => item.id === id);
    const opened = paneVisibility[id] ?? readSessionPane(accountId, id).open;
    if ((!opened && !(id in paneVisibility)) || (id !== 'pending-no-session' && !session)) return null;
    return (
      <div className="cm-session-pane" hidden={!visible} key={`${accountId ?? 'local'}:${id}`}>
      <PanesHost visible={visible} storageSession={id} workspace={session?.root}
      onAddToChat={(chip) => setMainChips((chips) => withContextChip(chips, chip))}
      activateSignal={paneSignal?.sessionId === (session?.id ?? undefined) ? paneSignal : null}
      turnReview={turnReview?.sessionId === id ? turnReview?.review : undefined}
      onOpenWorkspaceChanges={() => setTurnReview(null)}
      onEmpty={() => setPanesOpen(false, id)}
      canvasDemo={canvasDemo} parentLabel={session?.title} accountId={accountId} data={data} mentionFiles={mentionFiles}
      onNewCanvas={() => setComposerSeed((seed) => ({ text: '/canvas ', mode: 'code', nonce: seed.nonce + 1 }))}
      planSessionId={session?.id}
      devPreview={visible ? devServer.preview : undefined}
      onStopDevPreview={devServer.stop}
      latestPlanDocument={visible && latestPlan?.kind === 'plan' ? planBuildSource(latestPlan).documentId : undefined}
      onSendBrowserAnnotations={async (text) => {
        if (activeSessionId && tauriData.pendingApproval?.(activeSessionId)) {
          throw new Error('Resolve the pending command approval before sending browser feedback.');
        }
        await sendBrowserAnnotations(data, activeSessionId, text, activateSession);
        refreshFromSource();
      }}
      />
      </div>
    );
  }

  function openPane(kind: PaneKind, target?: string, line?: number): void {
    if (kind === 'diff') setTurnReview(null);
    setPanesOpen(true);
    setPaneSignal((s) => ({
      kind, target, line, sessionId: activeSessionId ?? undefined, nonce: (s?.nonce ?? 0) + 1,
      workspace: kind === 'canvas' && target ? activeSession?.root : undefined,
    }));
  }
  function openCanvasDemo(): void { setCanvasDemo(true); openPane('canvas'); }

  function refreshFromSource(): void { setSessions(data.sessions()); setVersion((v) => v + 1); }
  function activateSession(id: string): void {
    setActiveSessionId(id); setNav((n) => navPush(n, id)); assignFocused(id); setMainChips([]); setView('chat');
  }

  function handleNewChat(): void {
    setComposerSeed((seed) => ({ mode: 'code', text: '', nonce: seed.nonce + 1 }));
    activateSession(data.createSession().id);
    refreshFromSource();
  }
  function handleSelectSession(sessionId: string): void { activateSession(sessionId); setVersion((v) => v + 1); }

  function handleBack(): void {
    const { history, id } = navBack(nav);
    if (id === null) return;
    setNav(history); setActiveSessionId(id); assignFocused(id); setMainChips([]); setView('chat');
  }
  function handleForward(): void {
    const { history, id } = navForward(nav);
    if (id === null) return;
    setNav(history); setActiveSessionId(id); assignFocused(id); setMainChips([]); setView('chat');
  }

  function requestDelete(targetId: string | null): void {
    const target = sessions.find((session) => session.id === targetId);
    if (target) setSessionToDelete(target);
  }

  async function deleteConfirmed(targetId: string): Promise<void> {
    if (data.deleteSession) await data.deleteSession(targetId);
    else data.archiveSession(targetId);
    const remaining = data.sessions();
    refreshFromSource();
    forgetSession(targetId);
    setNav((history) => navRemove(history, targetId));
    if (targetId === activeSessionId) {
      const nextId = remaining[0]?.id ?? null;
      setActiveSessionId((current) => current === targetId ? nextId : current);
      if (nextId !== null) setNav((history) => navPush(history, nextId));
      assignFocused(nextId);
      setMainChips([]);
    }
    setSessionToDelete(undefined);
  }

  function forkActiveSession(): void {
    if (activeSessionId === null) return;
    const fork = data.forkSession(activeSessionId);
    if (!fork) return;
    refreshFromSource(); setActiveSessionId(fork.id); setNav((n) => navPush(n, fork.id)); assignFocused(fork.id); setView('chat');
  }

  function handleSend(text: string, ctx: ComposerSendContext): void {
    const side = /^\/(?:side|btw)(?:\s+([\s\S]+))?$/i.exec(text.trim());
    if (side && activeSessionId) {
      openPane('sidechat', side[1]?.trim());
      return;
    }
    // Keep file context in the prompt and send the selected mode as a
    // typed option for Rust-side policy enforcement.
    const prompt = augmentSendText(text, { mode: ctx.mode, chips: ctx.chips, attachments: ctx.attachments });
    const opts: CodeSendOptions = {
      model: ctx.modelId || undefined, mode: ctx.mode,
      attachmentIds: sendableAttachmentIds(ctx.attachments),
      action: ctx.action, chips: ctx.chips, contextFiles: workspaceContextFiles(ctx.chips), titleText: text,
    };
    const targetId = sendWithAutoCreate(data, activeSessionId, prompt, opts);
    if (targetId !== activeSessionId) activateSession(targetId);
    refreshFromSource();
  }

  async function handleBuildPlan(kind: PlanBuildKind, plan: PlanBuildSource): Promise<void> {
    const { prompt: text, planBuild } = await resolvePlanHandoff(plan, kind);
    const targetId = sendWithAutoCreate(data, activeSessionId, text, { mode: 'code', titleText: text, planBuild });
    if (targetId !== activeSessionId) activateSession(targetId);
    // Building runs in Code mode: drop any Plan chip (screenshot
    // 23_08_12 chain: chip gone once Build starts).
    setComposerSeed((seed) => ({ mode: 'code', text: seed.text, nonce: seed.nonce + 1 }));
    refreshFromSource();
  }

  function runAutomationSession(sessionId: string): void {
    setActiveSessionId(sessionId); setNav((n) => navPush(n, sessionId)); assignFocused(sessionId); setMainChips([]); setView('chat'); refreshFromSource();
  }
  function mutateActive(fn: (id: string) => void): void { if (activeSessionId !== null) { fn(activeSessionId); refreshFromSource(); } }

  function renderComposer(locationRow = true) {
    return (
      <Composer skillWorkspace={activeSession?.root}
        key={`composer-${composerSeed.nonce}`}
        data={data} sessionId={activeSessionId}
        chips={mainChips}
        onRemoveChip={(id) => setMainChips((chips) => withoutContextChip(chips, id))}
        onAddSelectionRef={(ref) => setMainChips((chips) => withContextChip(chips, chipFromSelection(ref)))}
        initialMode={composerSeed.mode}
        initialText={composerSeed.text}
        locationRow={locationRow}
        onOpenCanvas={() => openCanvasDemo()}
        onOpenMcpManage={() => { setCustomizeTabHint('MCPs'); setView('customize'); }}
        files={mentionFiles}
        externalSending={activeSessionId !== null ? data.isSending?.(activeSessionId) : undefined}
        onStop={() => { if (activeSessionId !== null) data.cancel?.(activeSessionId); refreshFromSource(); }}
        queuedMessages={activeSessionId !== null ? data.queuedMessages?.(activeSessionId) : undefined}
        onQueueMessage={activeSessionId !== null && data.queueMessage ? (text, options) => { const queued = data.queueMessage?.(activeSessionId, text, options); setMainChips([]); refreshFromSource(); return queued; } : undefined}
        onRemoveQueued={(index) => { if (activeSessionId !== null) { data.removeQueuedMessage?.(activeSessionId, index); refreshFromSource(); } }}
        onSend={(text, ctx) => { handleSend(text, ctx); setMainChips([]); }}
      />
    );
  }

  return (
    <div className="code-mode-root cm-shell-root" data-theme={theme} style={{ '--cm-sidebar-w': `${sidebarSize.width}px` } as CSSProperties}>
      {sessionToDelete ? (
        <DeleteSessionDialog session={sessionToDelete} onCancel={() => setSessionToDelete(undefined)}
          onConfirm={() => deleteConfirmed(sessionToDelete.id)} />
      ) : null}
      {view !== 'settings' ? (
      <Appbar
        panesOpen={panesOpen}
        onTogglePanes={() => setPanesOpen(!panesOpen)}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        filterOpen={filterOpen}
        onToggleFilter={() => { setSidebarOpen(true); setFilterOpen((open) => !open); }}
        canBack={canGoBack(nav)}
        onBack={handleBack}
        canForward={canGoForward(nav)}
        onForward={handleForward}
        view={view}
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        menuSession={activeSession ?? null}
        onSplit={openSplit}
        onTogglePin={() => mutateActive((id) => data.setPinned(id, !(activeSession?.pinned ?? false)))}
        onRename={() => setEditingId(activeSessionId)}
        onToggleUnread={() => mutateActive((id) => data.setUnread(id, !(activeSession?.unread ?? false)))}
        onFork={forkActiveSession}
        onArchive={() => requestDelete(activeSessionId)}
        onResetPermissions={activeSessionId && !planBuilding && clearSessionPermissions ? () => {
          void clearSessionPermissions(activeSessionId).then(
            () => setPermissionNotice({ text: 'Session command approvals cleared.', error: false }),
            (error: unknown) => setPermissionNotice({ text: String(error), error: true }),
          );
        } : undefined}
        editingId={editingId}
        onRenameCommit={(id, title) => { data.renameSession(id, title); setEditingId(null); refreshFromSource(); }}
        onRenameCancel={() => setEditingId(null)}
      />
      ) : null}

      <BrowserActionApproval sessions={sessions} />
      {permissionNotice ? <div className="cm-agent-notice" role={permissionNotice.error ? 'alert' : 'status'}>
        <span>{permissionNotice.text}</span>
        <button type="button" onClick={() => setPermissionNotice(null)}>Dismiss</button>
      </div> : null}
      {turnNotice ? (
        <div className="cm-agent-notice" role="status">
          <span>{turnNotice.failed ? 'Agent session needs attention' : 'Agent finished a turn'}</span>
          <button type="button" onClick={() => {
            activateSession(turnNotice.sessionId);
            data.setUnread(turnNotice.sessionId, false);
            setTurnNotice(null);
          }}>Open session</button>
          <button type="button" onClick={() => setTurnNotice(null)}>Dismiss</button>
        </div>
      ) : null}
      {view === 'settings' ? (
        <div className="cm-settings-wrap">
          <SettingsShell onBack={() => setView('chat')} userName={userName} />
        </div>
      ) : (
      <div className={`cm-layout${sidebarOpen ? '' : ' cm-layout--sidebar-closed'}`}>
        {sidebarOpen && (
          <aside className="cm-sidebar-col" aria-label="Sessions">
            <Sidebar
              sessions={sessions}
              activeSessionId={view === 'chat' ? activeSessionId : null}
              folderName={data.folderName()}
              accountId={accountId}
              userName={userName}
              onToggleSessionPin={(s) => { data.setPinned(s.id, !s.pinned); refreshFromSource(); }}
              onArchiveSession={(s) => requestDelete(s.id)}
              view={view}
              filterOpen={filterOpen}
              onToggleFilter={() => setFilterOpen((open) => !open)}
              onSelectSession={handleSelectSession}
              onNewChat={handleNewChat}
              onNewChatWithRoot={(root) => { const created = data.createSessionInRoot ? data.createSessionInRoot(root) : data.createSession(); activateSession(created.id); refreshFromSource(); }}
              onOpenAutomations={() => setView('automations')}
              onOpenCustomize={() => { setCustomizeTabHint('Rules'); setView('customize'); }}
              onOpenSettings={() => setView('settings')}
            />
            <SidebarResize {...sidebarSize} />
          </aside>
        )}

        <main className="cm-main">
          {view === 'marketplace' ? (
            <MarketplacePage
              folderName={data.folderName()}
              onManage={() => setView('customize')}
            />
          ) : view === 'customize' ? (
            <CustomizePage
              initialTab={customizeTabHint}
              onOpenMarketplace={() => setView('marketplace')}
              onDone={() => setView('chat')}
            />
          ) : view === 'automations' ? (
            <AutomationsPane data={data} onRunStarted={runAutomationSession} />
          ) : (
            <div className={`cm-content${hasPane ? ' cm-content--with-panes' : ''}`}
              style={hasPane
                ? {
                    gridTemplateColumns: paneSplit.width !== null
                      ? `${paneSplit.width}px 6px minmax(320px, 1fr)`
                      : 'minmax(360px, 1.15fr) 6px minmax(320px, 1fr)',
                  }
                : undefined}>
              <ChatSurface
                chatOverride={chat}
                messages={messages}
                activeTitle={activeSession?.title ?? 'Chat'}
                composerEmpty={renderComposer(false)}
                composerThread={renderComposer()}
                onPlanNewIdea={() =>
                  setComposerSeed((s) => ({ ...s, mode: 'plan', nonce: s.nonce + 1 }))}
                onSuggestion={(prompt) =>
                  setComposerSeed((s) => ({ ...s, text: prompt, nonce: s.nonce + 1 }))}
                onReviewChanges={(review) => {
                  openPane('diff');
                  setTurnReview({ sessionId: activeSessionId, review });
                }}
                onOpenCanvas={(file) => file ? openPane('canvas', file) : openCanvasDemo()}
                onBranch={forkActiveSession}
                onOpenBrowser={(url) => openPane('browser', url)}
                onBuildPlan={handleBuildPlan}
                planBuilding={planBuilding}
                splitView={splits.splitActive ? splits.renderTree() : null}
                showRail={!chat && !splits.splitActive && !panesOpen && messages.length > 0}
                folderName={data.folderName()}
                activeSessionId={activeSessionId}
                contextCompaction={activeSessionId ? data.contextCompaction?.(activeSessionId) : undefined}
                pendingApproval={activeSessionId !== null ? tauriData.pendingApproval?.(activeSessionId) : undefined}
                onDecideApproval={(decision) => {
                  if (activeSessionId !== null) return tauriData.decideApproval?.(activeSessionId, decision);
                }}
                hasDevServer={Boolean(devServer.preview)}
                browserActive={panesOpen && paneSignal?.kind === 'browser' && (paneSignal.sessionId === undefined || paneSignal.sessionId === activeSessionId)}
                onResume={activeSessionId !== null ? (text) => { sendWithAutoCreate(data, activeSessionId, text, { mode: 'code', titleText: text }); refreshFromSource(); } : undefined}
                onOpenPane={openPane}
                onOpenSession={handleSelectSession}
              />
              {hasPane ? <PaneSplitResize {...paneSplit} /> : null}
              <section className="cm-panes" aria-label="Pane" hidden={!hasPane}
                style={!hasPane ? { display: 'none' } : undefined}>
                {externalPane ?? [...paneIds].map(renderSessionPane)}
              </section>
            </div>
          )}
        </main>
      </div>
      )}
    </div>
  );
}
