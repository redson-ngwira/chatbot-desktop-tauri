import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { mockDataSource, type CodeDataSource } from './data.ts';
import MessageList from '../chat/MessageList.tsx';
import EmptyChat from '../chat/EmptyChat.tsx';
import Composer from '../composer/Composer.tsx';
import {
  withContextChip, withoutContextChip, type ComposerMode, type ContextChip,
} from '../composer/composerLogic.ts';
import SettingsShell from '../settings/page/SettingsShell.tsx';
import MarketplacePage from '../settings/marketplace/MarketplacePage.tsx';
import OnRepoRail from '../panes/OnRepoRail.tsx';
import type { PaneKind } from '../panes/paneModel.ts';
import type { CustomizeTab } from '../settings/customizeData.ts';
import PanesHost from './PanesHost.tsx';
import Appbar from './Appbar.tsx';
import {
  canGoBack, canGoForward, initialHistory, navBack, navForward, navPush,
} from './historyModel.ts';
import Sidebar, { type SidebarView } from '../sidebar/Sidebar.tsx';
import CustomizePage from '../settings/CustomizePage.tsx';
import './theme/tokens.css';
import './CodeApp.css';

export interface CodeAppProps {
  /** Data source; defaults to the shared mock (`mockDataSource`). */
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

function readDocumentTheme(): string {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export default function CodeApp({
  data: dataProp,
  accountId,
  panes,
  chat,
  children,
}: CodeAppProps) {
  const data = useMemo(() => dataProp ?? mockDataSource, [dataProp]);
  const [view, setView] = useState<SidebarView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);
  const [theme, setTheme] = useState(readDocumentTheme);
  const [sessions, setSessions] = useState(() => data.sessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    () => data.sessions()[0]?.id ?? null,
  );
  // Bumped after send/createSession so the (possibly mock) source is re-read.
  const [, setVersion] = useState(0);
  const [nav, setNav] = useState(() => initialHistory(data.sessions()[0]?.id ?? null));
  const [mainChips, setMainChips] = useState<ContextChip[]>([]);
  // Right pane starts closed (the "On <repo>" rail shows instead, per
  // screenshots 00_43_24+); opening a kind flips it open + activates.
  const [panesOpen, setPanesOpen] = useState(false);
  const [paneSignal, setPaneSignal] = useState<{ kind: PaneKind; nonce: number } | null>(null);
  const [customizeTabHint, setCustomizeTabHint] = useState<CustomizeTab>('Rules');
  // Starter/Plan-chip seeding: bumped nonce remounts the composer with
  // the seeded mode/text (empty-chat suggestions, screenshot 00_13_06).
  const [composerSeed, setComposerSeed] = useState<{ text: string; mode: ComposerMode; nonce: number }>(
    { text: '', mode: 'code', nonce: 0 },
  );

  // Mirror the host theme: chat-ui's useTheme writes
  // documentElement[data-theme]; observe it like the previous shell did.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = (): void => setTheme(readDocumentTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const messages = activeSessionId !== null ? data.messages(activeSessionId) : [];
  const rightPane = panes ?? children ?? (panesOpen ? (
    <PanesHost
      onAddToChat={(chip) => setMainChips((chips) => withContextChip(chips, chip))}
      activateSignal={paneSignal}
      onEmpty={() => setPanesOpen(false)}
    />
  ) : null);

  function openPane(kind: PaneKind): void {
    setPanesOpen(true);
    setPaneSignal((s) => ({ kind, nonce: (s?.nonce ?? 0) + 1 }));
  }

  function refreshFromSource(): void {
    setSessions(data.sessions());
    setVersion((v) => v + 1);
  }

  function handleNewChat(): void {
    const created = data.createSession();
    setActiveSessionId(created.id);
    setNav((n) => navPush(n, created.id));
    setMainChips([]);
    setView('chat');
    refreshFromSource();
  }

  function handleSelectSession(sessionId: string): void {
    setActiveSessionId(sessionId);
    setNav((n) => navPush(n, sessionId));
    setMainChips([]);
    setView('chat');
    setVersion((v) => v + 1);
  }

  function handleBack(): void {
    const { history, id } = navBack(nav);
    if (id === null) return;
    setNav(history);
    setActiveSessionId(id);
    setMainChips([]);
    setView('chat');
  }

  function handleForward(): void {
    const { history, id } = navForward(nav);
    if (id === null) return;
    setNav(history);
    setActiveSessionId(id);
    setMainChips([]);
    setView('chat');
  }

  function handleSend(text: string): void {
    if (activeSessionId === null) return;
    data.send(activeSessionId, text);
    refreshFromSource();
  }

  function openAutomations(): void {
    setView('automations');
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
        onOpenMcpManage={() => { setCustomizeTabHint('MCPs'); setView('customize'); }}
        onSend={(text) => { handleSend(text); setMainChips([]); }}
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
              <section className="cm-center" aria-label={activeSession?.title ?? 'Chat'}>
                {chat ?? (messages.length === 0 ? (
                  <EmptyChat
                    onPlanNewIdea={() =>
                      setComposerSeed((s) => ({ ...s, mode: 'plan', nonce: s.nonce + 1 }))}
                    onSuggestion={(prompt) =>
                      setComposerSeed((s) => ({ ...s, text: prompt, nonce: s.nonce + 1 }))}
                  >
                    {renderComposer(false)}
                  </EmptyChat>
                ) : (
                  <>
                    <div className="cm-thread-scroll">
                      <MessageList
                        messages={messages}
                        onReviewChanges={() => openPane('diff')}
                      />
                    </div>
                    <div className="cm-composer-zone">
                      {renderComposer()}
                    </div>
                  </>
                ))}
                {!chat && !panesOpen && messages.length > 0 ? (
                  <OnRepoRail folderName={data.folderName()} onOpen={openPane} />
                ) : null}
              </section>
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
