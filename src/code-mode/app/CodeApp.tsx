import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createDefaultDataSourceOnce, type CodeDataSource } from './tauriDataSource.ts';
import Composer, { type ComposerSendContext } from '../composer/Composer.tsx';
import { sendableAttachmentIds, withContextChip, withoutContextChip, type ComposerMode, type ContextChip } from '../composer/composerLogic.ts';
import { useMentionFiles } from '../composer/useMentionFiles.ts';
import SettingsShell from '../settings/page/SettingsShell.tsx';
import MarketplacePage from '../settings/marketplace/MarketplacePage.tsx';
import ChatSurface from './ChatSurface.tsx';
import { useChatSplits } from './useChatSplits.tsx';
import { useHostTheme } from './useHostTheme.ts';
import type { PaneKind } from '../panes/paneModel.ts';
import type { CustomizeTab } from '../settings/customizeData.ts';
import PanesHost from './PanesHost.tsx';
import Appbar from './Appbar.tsx';
import { canGoBack, canGoForward, initialHistory, navBack, navForward, navPush } from './historyModel.ts';
import Sidebar, { type SidebarView } from '../sidebar/Sidebar.tsx';
import CustomizePage from '../settings/CustomizePage.tsx';
import './theme/tokens.css';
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
  const [view, setView] = useState<SidebarView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);
  const theme = useHostTheme();
  const [sessions, setSessions] = useState(() => data.sessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => data.sessions()[0]?.id ?? null);
  const [, setVersion] = useState(0);
  useEffect(() => { // Tauri source hydrates async; refresh once settled.
    const onChanged = (): void => {
      refreshFromSource();
      setActiveSessionId((cur) => data.sessions().some((s) => s.id === cur) ? cur : data.sessions()[0]?.id ?? null);
    };
    window.addEventListener('redchats-agent-data-changed', onChanged);
    if ('ready' in data) void (data as { ready(): Promise<void> }).ready().then(onChanged);
    return () => window.removeEventListener('redchats-agent-data-changed', onChanged);
  }, [data]);
  const [nav, setNav] = useState(() => initialHistory(data.sessions()[0]?.id ?? null));
  const [mainChips, setMainChips] = useState<ContextChip[]>([]);
  const [panesOpen, setPanesOpen] = useState(false);
  const [canvasDemo, setCanvasDemo] = useState(false);
  const [paneSignal, setPaneSignal] = useState<{ kind: PaneKind; nonce: number } | null>(null);
  const [customizeTabHint, setCustomizeTabHint] = useState<CustomizeTab>('Rules');
  const [editingId, setEditingId] = useState<string | null>(null);
  const splits = useChatSplits({
    data,
    sessions,
    initialSessionId: data.sessions()[0]?.id ?? null,
    onSessionCreated: (id) => { setActiveSessionId(id); setNav((n) => navPush(n, id)); },
    onBeforeSplit: () => setPanesOpen(false),
    onArchiveShortcut: () => archiveActiveSession(),
    onOpenCanvas: () => openCanvasDemo(),
    onOpenBrowser: () => openPane('browser'),
    shortcutsEnabled: editingId === null,
  });
  const { assignFocused, openSplit } = splits;
  const [composerSeed, setComposerSeed] = useState<{ text: string; mode: ComposerMode; nonce: number }>({ text: '', mode: 'code', nonce: 0 });

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSessionId !== null ? data.messages(activeSessionId) : [];
  const rightPane = panes ?? children ?? (panesOpen ? (
    <PanesHost
      onAddToChat={(chip) => setMainChips((chips) => withContextChip(chips, chip))}
      activateSignal={paneSignal}
      onEmpty={() => setPanesOpen(false)}
      canvasDemo={canvasDemo} parentLabel={activeSession?.title} accountId={accountId}
    />
  ) : null);

  function openPane(kind: PaneKind): void {
    setPanesOpen(true); setPaneSignal((s) => ({ kind, nonce: (s?.nonce ?? 0) + 1 }));
  }

  function openCanvasDemo(): void { setCanvasDemo(true); openPane('canvas'); }
  const mentionFiles = useMentionFiles();

  function refreshFromSource(): void {
    setSessions(data.sessions());
    setVersion((v) => v + 1);
  }

  function handleNewChat(): void {
    const created = data.createSession();
    setActiveSessionId(created.id);
    setNav((n) => navPush(n, created.id));
    assignFocused(created.id);
    setMainChips([]);
    setView('chat');
    refreshFromSource();
  }

  function handleSelectSession(sessionId: string): void {
    setActiveSessionId(sessionId);
    setNav((n) => navPush(n, sessionId));
    assignFocused(sessionId);
    setMainChips([]);
    setView('chat');
    setVersion((v) => v + 1);
  }

  function handleBack(): void {
    const { history, id } = navBack(nav);
    if (id === null) return;
    setNav(history);
    setActiveSessionId(id);
    assignFocused(id);
    setMainChips([]);
    setView('chat');
  }

  function handleForward(): void {
    const { history, id } = navForward(nav);
    if (id === null) return;
    setNav(history);
    setActiveSessionId(id);
    assignFocused(id);
    setMainChips([]);
    setView('chat');
  }

  function archiveActiveSession(): void {
    if (activeSessionId === null) return;
    data.archiveSession(activeSessionId);
    const remaining = data.sessions();
    refreshFromSource();
    const nextId = remaining[0]?.id ?? null;
    setActiveSessionId(nextId);
    if (nextId !== null) setNav((n) => navPush(n, nextId));
    assignFocused(nextId);
    setMainChips([]);
  }

  function forkActiveSession(): void {
    if (activeSessionId === null) return;
    const fork = data.forkSession(activeSessionId);
    if (!fork) return;
    refreshFromSource();
    setActiveSessionId(fork.id);
    setNav((n) => navPush(n, fork.id));
    assignFocused(fork.id);
    setView('chat');
  }

  function handleSend(text: string, ctx: ComposerSendContext): void {
    if (activeSessionId === null) return;
    data.send(activeSessionId, text, { model: ctx.modelId || undefined, mode: ctx.mode, attachmentIds: sendableAttachmentIds(ctx.attachments) });
    refreshFromSource();
  }

  function openAutomations(): void { setView('automations'); }

  function mutateActive(fn: (id: string) => void): void {
    if (activeSessionId !== null) {
      fn(activeSessionId);
      refreshFromSource();
    }
  }

  function renderComposer(locationRow = true) {
    return (
      <Composer
        key={`composer-${composerSeed.nonce}`}
        data={data}
        chips={mainChips}
        onRemoveChip={(id) => setMainChips((chips) => withoutContextChip(chips, id))}
        initialMode={composerSeed.mode}
        initialText={composerSeed.text}
        locationRow={locationRow}
        onOpenCanvas={() => openCanvasDemo()}
        onOpenMcpManage={() => { setCustomizeTabHint('MCPs'); setView('customize'); }}
        files={mentionFiles}
        externalSending={activeSessionId !== null ? data.isSending?.(activeSessionId) : undefined}
        onStop={() => { if (activeSessionId !== null) data.cancel?.(activeSessionId); refreshFromSource(); }}
        onSend={(text, ctx) => { handleSend(text, ctx); setMainChips([]); }}
      />
    );
  }

  return (
    <div className="code-mode-root cm-shell-root" data-theme={theme}>
      {view !== 'settings' ? (
      <Appbar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        filterOpen={filterOpen}
        onToggleFilter={() => setFilterOpen((open) => !open)}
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
        onArchive={archiveActiveSession}
        editingId={editingId}
        onRenameCommit={(id, title) => {
          data.renameSession(id, title);
          setEditingId(null);
          refreshFromSource();
        }}
        onRenameCancel={() => setEditingId(null)}
      />
      ) : null}

      {view === 'settings' ? (
        <div className="cm-settings-wrap">
          <SettingsShell onBack={() => setView('chat')} />
        </div>
      ) : (
      <div className={`cm-layout${sidebarOpen ? '' : ' cm-layout--sidebar-closed'}`}>
        {sidebarOpen && (
          <aside className="cm-sidebar-col" aria-label="Sessions">
            <Sidebar
              sessions={sessions}
              activeSessionId={view === 'chat' ? activeSessionId : null}
              folderName={data.folderName()}
              view={view}
              filterOpen={filterOpen}
              onToggleFilter={() => setFilterOpen((open) => !open)}
              onSelectSession={handleSelectSession}
              onNewChat={handleNewChat}
              onOpenAutomations={openAutomations}
              onOpenCustomize={() => { setCustomizeTabHint('Rules'); setView('customize'); }}
              onOpenSettings={() => setView('settings')}
            />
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
            />
          ) : view === 'automations' ? (
            <div className="cm-automations">
              <h2 className="cm-automations-title">Automations</h2>
              <p className="cm-automations-text">
                No automations yet. Automations are not wired in this preview.
              </p>
            </div>
          ) : (
            <div className={`cm-content${rightPane !== undefined && rightPane !== null ? ' cm-content--with-panes' : ''}`}>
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
                onReviewChanges={() => openPane('diff')}
                onOpenCanvas={() => openCanvasDemo()}
                onBranch={forkActiveSession}
                onOpenBrowser={() => openPane('browser')}
                splitView={splits.splitActive ? splits.renderTree() : null}
                showRail={!chat && !splits.splitActive && !panesOpen && messages.length > 0}
                folderName={data.folderName()}
                onOpenPane={openPane}
              />
              {rightPane !== undefined && rightPane !== null && (
                <section className="cm-panes" aria-label="Pane">{rightPane}</section>
              )}
            </div>
          )}
        </main>
      </div>
      )}
    </div>
  );
}
