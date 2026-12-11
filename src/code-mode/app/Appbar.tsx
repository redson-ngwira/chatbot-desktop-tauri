import {
  ArrowLeft, ArrowRight, Monitor, PanelLeft, PanelRight, Search,
} from 'lucide-react';
import type { SessionItem } from './data.ts';
import type { SidebarView } from '../sidebar/Sidebar.tsx';
import SessionTabs from './SessionTabs.tsx';
import AppbarMenu from './AppbarMenu.tsx';
import { Button, Tooltip } from '../ui/index.ts';

export interface AppbarProps {
  sidebarOpen: boolean;
  onToggleSidebar(): void;
  filterOpen: boolean;
  onToggleFilter(): void;
  canBack: boolean;
  panesOpen?: boolean;
  onTogglePanes?: () => void;
  onBack(): void;
  canForward: boolean;
  onForward(): void;
  view: SidebarView;
  sessions: SessionItem[];
  activeSessionId: string | null;
  onSelectSession(sessionId: string): void;
  onNewChat(): void;
  /** Active session for the overflow menu (screenshot 01_03_49). */
  menuSession: SessionItem | null;
  onSplit(dir: 'row' | 'col'): void;
  onTogglePin(): void;
  onRename(): void;
  onToggleUnread(): void;
  onFork(): void;
  onArchive(): void;
  onResetPermissions?: () => void;
  editingId: string | null;
  onRenameCommit(sessionId: string, title: string): void;
  onRenameCancel(): void;
}

export default function Appbar({
  sidebarOpen, onToggleSidebar, filterOpen, onToggleFilter,
  panesOpen, onTogglePanes, canBack, onBack, canForward, onForward,
  view, sessions, activeSessionId, onSelectSession, onNewChat,
  menuSession, onSplit, onTogglePin, onRename, onToggleUnread, onFork, onArchive, onResetPermissions,
  editingId, onRenameCommit, onRenameCancel,
}: AppbarProps) {
  return (
    <header className={`cm-appbar${sidebarOpen ? '' : ' cm-appbar--sidebar-closed'}`}>
      <span className="cm-appbar-left">
        <Tooltip label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-expanded={sidebarOpen}
            onClick={onToggleSidebar}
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
            onClick={onToggleFilter}
          >
            <Search size={16} />
          </Button>
        </Tooltip>
        <Tooltip label="Back">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Back"
            disabled={!canBack}
            onClick={onBack}
          >
            <ArrowLeft size={15} />
          </Button>
        </Tooltip>
        <Tooltip label="Forward">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Forward"
            disabled={!canForward}
            onClick={onForward}
          >
            <ArrowRight size={15} />
          </Button>
        </Tooltip>
      </span>

      <span className="cm-appbar-center">
        {view === 'customize' || view === 'marketplace' ? (
          <span className="cm-appbar-title">{view === 'marketplace' ? 'Marketplace' : 'Customize'}</span>
        ) : view === 'automations' ? (
          <>
            <span className="cm-session-pill">
              <Monitor size={13} aria-hidden="true" />
              <span className="cm-session-pill-title">Automations</span>
            </span>
            <span className="cm-appbar-mode">Agent</span>
          </>
        ) : (
          <SessionTabs
            sessions={sessions}
            activeSessionId={activeSessionId}
            onSelect={onSelectSession}
            onNew={onNewChat}
            editingId={editingId}
            onRenameCommit={onRenameCommit}
            onRenameCancel={onRenameCancel}
          />
        )}
      </span>

      <span className="cm-appbar-right">
        {view === 'chat' && onTogglePanes ? <Tooltip label={panesOpen ? 'Hide workspace pane' : 'Show workspace pane'}>
          <Button variant="ghost" size="icon" aria-label={panesOpen ? 'Hide workspace pane' : 'Show workspace pane'}
            aria-expanded={panesOpen} onClick={onTogglePanes}><PanelRight size={16} /></Button>
        </Tooltip> : null}
        <AppbarMenu
          session={menuSession}
          onSplit={onSplit}
          onTogglePin={onTogglePin}
          onRename={onRename}
          onToggleUnread={onToggleUnread}
          onFork={onFork}
          onArchive={onArchive}
          onResetPermissions={onResetPermissions}
        />
      </span>
    </header>
  );
}
