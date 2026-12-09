import { useEffect, useState } from 'react';
import {
  Blocks, Filter, FolderOpen, FolderPlus, Home, ListFilter, Plus, Settings, Workflow,
} from 'lucide-react';
import type { SessionItem } from '../app/data.ts';
import type { ProjectInfo } from '../bridge/shapes/project.ts';
import { agentOpenInEditor } from '../bridge/ports/ide.ts';
import {
  canPickWorkspaceFolder, forgetWorkspaceProject, loadRememberedProjects, pickWorkspaceFolder,
  selectWorkspaceProject, useWorkspaceState,
} from '../app/workspaceRoot.ts';
import { Button, Input, ScrollArea } from '../ui/index.ts';
import { NavRow, RepoGroupSection, SessionRow } from './SidebarRows.tsx';
import {
  buildSidebarModel, filterSessions, groupSessionsByRepo, userInitials,
} from './model.ts';
import './sidebar.css';

export type SidebarView = 'chat' | 'customize' | 'automations' | 'settings' | 'marketplace';

export interface SidebarProps {
  sessions: SessionItem[];
  activeSessionId: string | null;
  folderName: string;
  /** Host account id for the project commands; absent = picker unavailable. */
  accountId?: string | null;
  userName?: string;
  /** Session hover actions (real host ops); absent = no action buttons. */
  onToggleSessionPin?(session: SessionItem): void;
  onArchiveSession?(session: SessionItem): void;
  view: SidebarView;
  /** Session filter input visibility (appbar search + section filter button). */
  filterOpen: boolean;
  onToggleFilter(): void;
  onSelectSession(sessionId: string): void;
  onNewChat(): void;
  /** New chat bound to an explicit root (null = No Repo); when absent,
   * per-repo "+" falls back to selecting that workspace then onNewChat. */
  onNewChatWithRoot?(root: string | null): void;
  onOpenAutomations(): void;
  onOpenCustomize(): void;
  onOpenSettings(): void;
}

export default function Sidebar({
  sessions,
  activeSessionId,
  folderName,
  accountId,
  userName = 'Account',
  view,
  filterOpen,
  onToggleFilter,
  onSelectSession,
  onNewChat,
  onNewChatWithRoot,
  onOpenAutomations,
  onOpenCustomize,
  onOpenSettings,
  onToggleSessionPin,
  onArchiveSession,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const model = buildSidebarModel(folderName);
  const workspace = useWorkspaceState();
  // Folder-bound grouping: sessions file under their own root's repo
  // row (remembered projects first, synthesised rows for forgotten
  // roots, rootless chats under No Repo). The selected workspace is
  // only a highlight + the default root for NEW chats; it never
  // re-buckets existing sessions.
  const grouped = groupSessionsByRepo(filterSessions(sessions, query), workspace.projects);
  const visiblePinned = grouped.pinned;
  const totalVisible =
    visiblePinned.length +
    grouped.groups.reduce((count, group) => count + group.sessions.length, 0) +
    grouped.noRepo.length;
  const canPick = canPickWorkspaceFolder(accountId);
  const accountArg = accountId ?? undefined;

  // Remembered projects (host `code_projects`, most-recent-first).
  useEffect(() => {
    if (!canPick) return;
    void loadRememberedProjects(undefined, accountArg).catch(() => undefined);
  }, [accountArg, canPick]);

  function handleAddRepository(): void {
    // Cancelled picker resolves null: no-op, root untouched, no toast.
    void pickWorkspaceFolder(undefined, accountArg)
      .then((info) => { if (info !== null) onNewChat(); })
      .catch(() => undefined);
  }

  function handleSelectProject(project: ProjectInfo): void {
    void selectWorkspaceProject(project, undefined, accountArg).catch(() => undefined);
  }

  function handleNewChatInProject(project: ProjectInfo): void {
    if (onNewChatWithRoot !== undefined) {
      // Highlight follows the click; the explicit root binds the new
      // chat to this repo immediately (no select-then-create race).
      void selectWorkspaceProject(project, undefined, accountArg).catch(() => undefined);
      onNewChatWithRoot(project.path);
      return;
    }
    void selectWorkspaceProject(project, undefined, accountArg)
      .then(() => onNewChat())
      .catch(() => undefined);
  }

  function handleNewChatNoRepo(): void {
    if (onNewChatWithRoot !== undefined) onNewChatWithRoot(null);
    else onNewChat();
  }

  function handleNewChatInGroup(path: string): void {
    if (onNewChatWithRoot !== undefined) onNewChatWithRoot(path);
    else onNewChat();
  }

  function handleForgetProject(project: ProjectInfo): void {
    void forgetWorkspaceProject(project, undefined, accountArg).catch(() => undefined);
  }

  function handleOpenProjectInEditor(project: ProjectInfo): void {
    void agentOpenInEditor(project.path).catch(() => undefined);
  }

  function renderSessionRow(session: SessionItem) {
    return (
      <SessionRow
        key={session.id}
        session={session}
        active={session.id === activeSessionId}
        onSelect={() => onSelectSession(session.id)}
        onTogglePin={onToggleSessionPin ? () => onToggleSessionPin(session) : undefined}
        onArchive={onArchiveSession ? () => onArchiveSession(session) : undefined}
      />
    );
  }

  return (
    <div className="cm-sidebar">
      <nav className="cm-sidebar-nav" aria-label="Code">
        <NavRow
          icon={<Filter size={15} />}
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
            aria-label="Add repository"
            disabled={!canPick}
            title={canPick ? 'Add repository — choose a folder' : 'Folder picker is only available in the desktop app'}
            onClick={handleAddRepository}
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

          {grouped.groups.map((group) => (
            // While filtering, empty sections disappear; unfiltered,
            // remembered repos always show their row (see RepoGroupSection).
            query.trim() !== '' && group.sessions.length === 0 ? null : (
              <RepoGroupSection
                key={group.path}
                group={group}
                selected={workspace.root === group.path}
                canOpen={canPick}
                queryBlank={query.trim() === ''}
                onSelectProject={handleSelectProject}
                onNewChatInProject={handleNewChatInProject}
                onForgetProject={handleForgetProject}
                onOpenInEditor={handleOpenProjectInEditor}
                onNewChatInGroup={handleNewChatInGroup}
                renderSession={renderSessionRow}
              />
            )
          ))}

          {grouped.groups.length === 0 && model.showRepoRow && model.folderLabel !== null ? (
            <div className="cm-repo-row" title={workspace.root ?? undefined}>
              <FolderOpen size={14} aria-hidden="true" />
              <span className="cm-repo-row-label">{model.folderLabel}</span>
            </div>
          ) : null}

          {totalVisible === 0 && (query.trim() !== '' || grouped.groups.length === 0) ? (
            <p className="cm-sidebar-empty">
              {query.trim() !== '' ? 'No matching sessions.' : 'No sessions yet.'}
            </p>
          ) : null}

          {model.showNoRepoRow && (
            <>
              <div className="cm-repo-row cm-repo-row--empty" aria-label="No repository">
                <Home size={14} aria-hidden="true" />
                <span className="cm-repo-row-label">No Repo</span>
                <span style={{ flex: 1 }} />
                <Button
                  variant="ghost"
                  size="icon"
                  className="cm-sidebar-icon-btn"
                  aria-label="New chat with no repository"
                  title="New chat"
                  onClick={handleNewChatNoRepo}
                >
                  <Plus size={14} />
                </Button>
              </div>
              {grouped.noRepo.map(renderSessionRow)}
            </>
          )}
        </div>
      </ScrollArea>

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
