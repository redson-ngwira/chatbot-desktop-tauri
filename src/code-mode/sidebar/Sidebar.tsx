import { useState, type ReactNode } from 'react';
import {
  Blocks, Check, CircleDashed, Clock, FolderOpen, FolderPlus, Github, Home, ListFilter, Plus, Settings, Workflow,
} from 'lucide-react';
import type { SessionItem } from '../app/data.ts';
import { Button, Input, ScrollArea } from '../ui/index.ts';
import {
  buildSidebarModel, filterSessions, pinnedSessions, repoSessions, userInitials,
} from './model.ts';
import './sidebar.css';

export type SidebarView = 'chat' | 'customize' | 'automations' | 'settings' | 'marketplace';

export interface SidebarProps {
  sessions: SessionItem[];
  activeSessionId: string | null;
  folderName: string;
  userName?: string;
  view: SidebarView;
  /** Session filter input visibility (appbar search + section filter button). */
  filterOpen: boolean;
  onToggleFilter(): void;
  onSelectSession(sessionId: string): void;
  onNewChat(): void;
  onOpenAutomations(): void;
  onOpenCustomize(): void;
  onOpenSettings(): void;
}

function NavRow({
  icon, label, active, onClick,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className={`cm-nav-row${active ? ' cm-nav-row--active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="cm-nav-row-icon" aria-hidden="true">{icon}</span>
      <span className="cm-nav-row-label">{label}</span>
    </button>
  );
}

function SessionStatusGlyph({ session }: { session: SessionItem }) {
  if (session.status === 'running') {
    return <span className="cm-session-dot cm-session-dot--running" aria-hidden="true" />;
  }
  if (session.status === 'waiting') {
    return <Clock size={12} className="cm-session-glyph" aria-hidden="true" />;
  }
  if (session.status === 'done') {
    return <Check size={12} className="cm-session-glyph" aria-hidden="true" />;
  }
  return <span className="cm-session-dot" aria-hidden="true" />;
}

export default function Sidebar({
  sessions,
  activeSessionId,
  folderName,
  userName = 'tipeze ndalama3',
  view,
  filterOpen,
  onToggleFilter,
  onSelectSession,
  onNewChat,
  onOpenAutomations,
  onOpenCustomize,
  onOpenSettings,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const model = buildSidebarModel(folderName);
  const visiblePinned = filterSessions(pinnedSessions(sessions), query);
  const visibleSessions = filterSessions(repoSessions(sessions), query);

  function renderSessionRow(session: SessionItem) {
    const active = session.id === activeSessionId;
    return (
      <button
        key={session.id}
        type="button"
        className={`cm-session-row${active ? ' cm-session-row--active' : ''}`}
        aria-current={active ? 'true' : undefined}
        aria-label={session.unread ? `${session.title} (unread)` : session.title}
        onClick={() => onSelectSession(session.id)}
      >
        <SessionStatusGlyph session={session} />
        <span className="cm-session-title">{session.title}</span>
        {session.unread && (
          <>
            <span className="cm-unread-dot" aria-hidden="true" />
            <span className="cm-sr-only">(unread)</span>
          </>
        )}
        <span className="cm-session-time">{session.updatedLabel}</span>
      </button>
    );
  }

  return (
    <div className="cm-sidebar">
      <nav className="cm-sidebar-nav" aria-label="Code">
        <NavRow
          icon={(
            <span className="cm-plus-circle" aria-hidden="true">
              <Plus size={12} strokeWidth={2.5} />
            </span>
          )}
          label="New Chat"
          active={view === 'chat' && activeSessionId === null}
          onClick={onNewChat}
        />
        <NavRow
          icon={<Workflow size={15} />}
          label="Automations"
          active={view === 'automations'}
          onClick={onOpenAutomations}
        />
        <NavRow
          icon={<Blocks size={15} />}
          label="Customize"
          active={view === 'customize' || view === 'marketplace'}
          onClick={onOpenCustomize}
        />
      </nav>

      <div className="cm-sidebar-repos-head">
        <span className="cm-sidebar-repos-title">Repositories</span>
        <span className="cm-sidebar-repos-actions">
          <Button
            variant="ghost"
            size="icon"
            className="cm-sidebar-icon-btn"
            aria-label="Filter sessions"
            aria-pressed={filterOpen}
            title="Filter sessions"
            onClick={onToggleFilter}
          >
            <ListFilter size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="cm-sidebar-icon-btn"
            aria-label="Add repository (not available in this preview)"
            aria-disabled="true"
            title="Repository selection is not wired in this preview"
            onClick={(event) => event.preventDefault()}
          >
            <FolderPlus size={14} />
          </Button>
        </span>
      </div>

      {filterOpen && (
        <div className="cm-sidebar-filter">
          <Input
            inputSize="sm"
            autoFocus
            value={query}
            aria-label="Filter sessions"
            placeholder="Filter sessions"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}

      <ScrollArea className="cm-sidebar-scroll">
        <div className="cm-sidebar-repos">
          {visiblePinned.length > 0 ? (
            <>
              <div className="cm-sidebar-section-head">Pinned</div>
              {visiblePinned.map(renderSessionRow)}
            </>
          ) : null}

          {model.showRepoRow && model.folderLabel !== null && (
            <div className="cm-repo-row">
              <FolderOpen size={14} aria-hidden="true" />
              <span className="cm-repo-row-label">{model.folderLabel}</span>
            </div>
          )}

          {visibleSessions.map(renderSessionRow)}

          {visibleSessions.length === 0 && (
            <p className="cm-sidebar-empty">
              {query.trim() !== ''
                ? 'No matching sessions.'
                : sessions.length === 0
                  ? 'No sessions yet.'
                  : 'No agents yet.'}
            </p>
          )}

          {model.showNoRepoRow && (
            <div className="cm-repo-row cm-repo-row--empty" aria-label="No repository">
              <Home size={14} aria-hidden="true" />
              <span className="cm-repo-row-label">No Repo</span>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="cm-getting-started">
        <div className="cm-gs-head">
          <span className="cm-gs-title">Getting Started</span>
          <span className="cm-gs-progress">
            1/3
            <CircleDashed size={13} className="cm-gs-ring" aria-hidden="true" />
          </span>
        </div>
        <Button
          variant="secondary"
          className="cm-gs-btn"
          aria-disabled="true"
          title="GitHub connection isn't available in this preview"
          onClick={(event) => event.preventDefault()}
        >
          <Github size={13} aria-hidden="true" />
          Connect GitHub
        </Button>
      </div>

      <div className="cm-user-chip">
        <span className="cm-user-avatar" aria-hidden="true">{userInitials(userName)}</span>
        <span className="cm-user-name" title={userName}>{userName}</span>
        <Button
          variant="ghost"
          size="icon"
          className="cm-sidebar-icon-btn"
          aria-label="Open settings"
          title="Open settings"
          onClick={onOpenSettings}
        >
          <Settings size={15} />
        </Button>
      </div>
    </div>
  );
}
