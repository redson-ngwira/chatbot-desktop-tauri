import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ExternalLink, Monitor, PanelLeft, Search,
} from 'lucide-react';
import { mockDataSource, type CodeDataSource } from './data.ts';
import MessageList from '../chat/MessageList.tsx';
import Composer from '../composer/Composer.tsx';
import PanesHost from './PanesHost.tsx';
import Sidebar, { type SidebarView } from '../sidebar/Sidebar.tsx';
import CustomizePage from '../settings/CustomizePage.tsx';
import { Button, Tooltip } from '../ui/index.ts';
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
  const rightPane = panes ?? children ?? <PanesHost />;

  function refreshFromSource(): void {
    setSessions(data.sessions());
    setVersion((v) => v + 1);
  }

  function handleNewChat(): void {
    const created = data.createSession();
    setActiveSessionId(created.id);
    setView('chat');
    refreshFromSource();
  }

  function handleSelectSession(sessionId: string): void {
    setActiveSessionId(sessionId);
    setView('chat');
    setVersion((v) => v + 1);
  }

  function handleSend(text: string): void {
    if (activeSessionId === null) return;
    data.send(activeSessionId, text);
    refreshFromSource();
  }

  function openAutomations(): void {
    setView('automations');
  }

  return (
    <div className="code-mode-root cm-shell-root" data-theme={theme}>
      <header className={`cm-appbar${sidebarOpen ? '' : ' cm-appbar--sidebar-closed'}`}>
        <span className="cm-appbar-left">
          <Tooltip label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}>
            <Button
              variant="ghost"
              size="icon"
              aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              <PanelLeft size={16} />
            </Button>
          </Tooltip>
          <Tooltip label="Search sessions">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Search sessions"
              aria-pressed={filterOpen}
              onClick={() => setFilterOpen((open) => !open)}
            >
              <Search size={16} />
            </Button>
          </Tooltip>
        </span>

        <span className="cm-appbar-center">
          {view === 'customize' ? (
            <span className="cm-appbar-title">Customize</span>
          ) : (
            <>
              <span className="cm-session-pill">
                <Monitor size={13} aria-hidden="true" />
                <span className="cm-session-pill-title">
                  {view === 'automations' ? 'Automations' : (activeSession?.title ?? 'New chat')}
                </span>
              </span>
              <span className="cm-appbar-mode">Agent</span>
            </>
          )}
        </span>

        <span className="cm-appbar-right">
          <Tooltip label="Open in IDE (not wired in this preview)">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open in IDE (not available in this preview)"
              aria-disabled="true"
              title="IDE handoff is not wired in this preview"
              onClick={(event) => event.preventDefault()}
            >
              <ExternalLink size={15} />
            </Button>
          </Tooltip>
        </span>
      </header>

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
              onOpenCustomize={() => setView('customize')}
              onOpenSettings={() => setView('customize')}
            />
          </aside>
        )}

        <main className="cm-main">
          {view === 'customize' ? (
            <CustomizePage />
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
                {chat ?? (
                  <>
                    <div className="cm-thread-scroll">
                      <MessageList messages={messages} />
                    </div>
                    <div className="cm-composer-zone">
                      <Composer
                        data={data}
                        showWelcome={messages.length === 0}
                        onSend={(text) => handleSend(text)}
                      />
                    </div>
                  </>
                )}
              </section>
              {rightPane !== undefined && rightPane !== null && (
                <section className="cm-panes" aria-label="Pane">{rightPane}</section>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
