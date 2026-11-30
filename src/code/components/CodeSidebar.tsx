import {
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Folder,
  LayoutGrid,
  Plug,
  Plus,
  Search,
  Settings,
  GitPullRequest,
  Bell,
} from 'lucide-react';

interface Props {
  project: string;
  title: string;
  awaiting: boolean;
  onNewChat: () => void;
  onOpenFolder: () => void;
}

const LINKS = [
  { label: 'New chat', icon: Plus },
  { label: 'Pull requests', icon: GitPullRequest },
  { label: 'Scheduled', icon: Clock3 },
  { label: 'Plugins', icon: Plug },
  { label: 'Explore', icon: LayoutGrid },
];

export default function CodeSidebar({ project, title, awaiting, onNewChat, onOpenFolder }: Props) {
  return (
    <aside className="code-sidebar">
      <div className="code-sidebar-head">
        <button className="code-brand" onClick={onOpenFolder}>
          Redchats <ChevronDown size={13} />
        </button>
        <span className="code-sidebar-icons">
          <Search size={15} />
          <Bell size={15} />
        </span>
      </div>
      <nav className="code-nav">
        {LINKS.map(({ label, icon: Icon }) => (
          <button key={label} onClick={label === 'New chat' ? onNewChat : undefined}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>
      <section className="code-side-section">
        <div className="code-side-label">Projects</div>
        <button className="code-project" onClick={onOpenFolder}>
          <Folder size={15} /> <span>{project || 'Open a project'}</span>
        </button>
        {title && (
          <div className="code-session">
            <span>{title}</span>
            {awaiting && <em className="code-awaiting">Awaiting approval</em>}
          </div>
        )}
      </section>
      <section className="code-side-section">
        <div className="code-side-label">Recents</div>
        <button className="code-side-more">
          Show more <ChevronRight size={13} />
        </button>
      </section>
      <footer className="code-sidebar-foot">
        <button>
          <Settings size={15} /> Settings
        </button>
        <button aria-label="Help">
          <CircleHelp size={15} />
        </button>
      </footer>
    </aside>
  );
}
