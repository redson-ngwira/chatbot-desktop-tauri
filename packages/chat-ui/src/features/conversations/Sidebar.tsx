import BrandMark from '../../shared/brand/BrandMark';
import NavigationGlyph from '../../shared/brand/NavigationGlyph';
import { Fragment } from 'react';
import { historyGroups } from './historyGroups';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import WorkNotifications from './WorkNotifications';
import ConversationActionItems from './ConversationActionItems';
import {
  Images,
  CalendarClock,
  ArrowUpRight,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  Pin,
  Search,
  Settings2,
} from 'lucide-react';
import type { Conversation, Session } from '../../shared/types';
import ProjectsSidebar from '../projects/ProjectsSidebar';
import type { ProjectsState } from '../projects/state';
import AccountMenu from '../account/AccountMenu';
import type { AccountDestination } from '../account/types';
interface Props {
  libraryActive?: 'images' | 'all';
  onLibrary: (kind?: import('../library/types').Kind) => void;
  onSkills: () => void;
  onPlugins: () => void;
  pluginsActive?: boolean;
  schedulesActive?: boolean;
  onSchedules: () => void;
  onOpenWorkRun?: (conversationId: string, runId: string) => void;
  projects: ProjectsState;
  onProjects: (id?: string) => void;
  onCreateProject: () => void;
  onMove: (chat: Conversation) => void;
  sidebar: boolean;
  dialogOpen: boolean;
  busy: boolean;
  session: Session | null;
  cloudAvailable?: boolean;
  chats: Conversation[];
  current: Conversation | null;
  onSearch: () => void;
  menu: string | null;
  setMenu: (value: string | null) => void;
  hasMore: boolean;
  loadingMore: boolean;
  newChat: () => void;
  openChat: (id: string) => Promise<void>;
  pin: (chat: Conversation) => void;
  archive: (chat: Conversation) => void;
  loadMore: () => Promise<void>;
  logout: () => Promise<void>;
  onCollapse: () => void;
  onSettings: () => void;
  onAccountNavigate: (destination: AccountDestination) => void;
  onLogin: () => void;
  onRename: (chat: Conversation) => void;
  onDelete: (chat: Conversation) => void;
}
export default function Sidebar({
  onLibrary,
  libraryActive,
  onSkills,
  onPlugins,
  pluginsActive,
  schedulesActive,
  onSchedules,
  onOpenWorkRun,
  projects,
  onProjects,
  onCreateProject,
  onMove,
  sidebar,
  dialogOpen,
  busy,
  session,
  cloudAvailable = true,
  chats,
  current,
  onSearch,
  menu,
  setMenu,
  hasMore,
  loadingMore,
  newChat,
  openChat,
  pin,
  archive,
  loadMore,
  logout,
  onCollapse,
  onSettings,
  onAccountNavigate,
  onLogin,
  onRename,
  onDelete,
}: Props) {
  return (
    <aside
      className={`sidebar ${sidebar ? 'sidebar-open' : ''}`}
      aria-label="Chat navigation"
      inert={dialogOpen}
    >
      <div className="sidebar-brand">
        <button className="brand" onClick={newChat} disabled={busy}>
          <BrandMark size={25} decorative />
          <span>Redchats</span>
        </button>
        <div className="sidebar-header-actions">
          {session?.user && cloudAvailable && onOpenWorkRun ? (
            <WorkNotifications key={session.user.id} onOpen={onOpenWorkRun} />
          ) : null}
          <button
            className="icon-button"
            onClick={onSearch}
            disabled={!session || !cloudAvailable}
            aria-label="Search chats"
            title="Search chats"
          >
            <Search size={18} strokeWidth={1.7} />
          </button>
          <button
            className="icon-button sidebar-collapse"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            onClick={onCollapse}
          >
            <PanelLeftClose size={18} strokeWidth={1.7} />
          </button>
        </div>
      </div>
      <button
        className="new-chat"
        onClick={newChat}
        disabled={busy}
        aria-current={
          !libraryActive && !pluginsActive && !schedulesActive && !current ? 'page' : undefined
        }
      >
        <NavigationGlyph name="chat" size={18} />
        <span>New chat</span>
      </button>
      {session?.user && (
        <button
          className="sidebar-scheduled"
          type="button"
          aria-current={schedulesActive ? 'page' : undefined}
          onClick={onSchedules}
        >
          <CalendarClock size={18} strokeWidth={1.7} />
          <span>Scheduled tasks</span>
        </button>
      )}
      {session?.user && (
        <nav className="library-nav" aria-label="Your workspace">
          <button
            className="settings-nav"
            aria-current={libraryActive === 'images' ? 'page' : undefined}
            onClick={() => onLibrary('images')}
          >
            <Images size={18} strokeWidth={1.7} />
            <span>Images</span>
          </button>
          <button
            className="settings-nav"
            aria-current={libraryActive === 'all' ? 'page' : undefined}
            onClick={() => onLibrary()}
          >
            <NavigationGlyph name="library" size={18} />
            <span>Library</span>
          </button>
          <button
            className="settings-nav"
            onClick={onPlugins}
            aria-current={pluginsActive ? 'page' : undefined}
          >
            <NavigationGlyph name="plugins" size={18} />
            <span>Apps</span>
          </button>
        </nav>
      )}
      <div className="sidebar-scroll">
        {session?.user && (
          <ProjectsSidebar state={projects} onOpen={onProjects} onCreate={onCreateProject} />
        )}
        <div className="history-label">
          <span>Recents</span>
        </div>
        <nav className="history-list" aria-label="Saved conversations">
          {chats.length ? (
            historyGroups(chats).map(({ chat, heading }) => (
              <Fragment key={chat.id}>
                {heading === 'Pinned' && <div className="history-group-label">Pinned</div>}
                <div
                  className={`history-row ${!libraryActive && !pluginsActive && current?.id === chat.id ? 'active' : ''}`}
                  key={chat.id}
                >
                  <button
                    className="history-chat"
                    onClick={() => void openChat(chat.id)}
                    disabled={busy}
                    title={chat.title}
                    aria-current={
                      !libraryActive && !pluginsActive && current?.id === chat.id
                        ? 'page'
                        : undefined
                    }
                  >
                    {chat.pinned && <Pin size={13} />}
                    <span>{chat.title}</span>
                  </button>
                  <Dropdown.Root
                    open={menu === chat.id}
                    onOpenChange={(open) => setMenu(open ? chat.id : null)}
                  >
                    <Dropdown.Trigger
                      className="history-more icon-button"
                      aria-label={`Options for ${chat.title}`}
                      disabled={busy}
                    >
                      <MoreHorizontal size={16} />
                    </Dropdown.Trigger>
                    <Dropdown.Portal>
                      <Dropdown.Content
                        className="workspace-menu"
                        side="right"
                        align="start"
                        sideOffset={6}
                        collisionPadding={12}
                      >
                        <ConversationActionItems
                          chat={chat}
                          busy={busy}
                          actions={{
                            onPin: (value) => {
                              setMenu(null);
                              void pin(value);
                            },
                            onArchive: (value) => {
                              setMenu(null);
                              void archive(value);
                            },
                            onMove,
                            onRename,
                            onDelete,
                          }}
                        />
                      </Dropdown.Content>
                    </Dropdown.Portal>
                  </Dropdown.Root>
                </div>
              </Fragment>
            ))
          ) : (
            <div className="history-empty">
              <MessageSquare size={22} />
              <p>No conversations yet</p>
              <span>Your chats will appear here.</span>
            </div>
          )}
          {hasMore && (
            <button className="load-older" disabled={loadingMore} onClick={() => void loadMore()}>
              {loadingMore ? 'Loading…' : 'Load older conversations'}
            </button>
          )}
        </nav>
      </div>
      <div className="sidebar-bottom">
        {session?.user ? (
          <>
            <AccountMenu
              user={session.user}
              busy={busy}
              hidden={dialogOpen}
              onNavigate={onAccountNavigate}
              onLogout={logout}
              onSkills={onSkills}
            />
            <button className="sidebar-settings-pill" onClick={onSettings}>
              <Settings2 size={15} strokeWidth={1.7} />
              <span className="sr-only">Settings</span>
            </button>
          </>
        ) : (
          <>
            <button className="settings-nav" onClick={onSettings} disabled={!session}>
              <Settings2 size={17} />
              <span>Settings</span>
            </button>
            <button className="sidebar-signin" onClick={onLogin} disabled={!session || !cloudAvailable}>
              Sign in to your space <ArrowUpRight size={17} />
            </button>
          </>
        )}
      </div>
    </aside>
  );
}
