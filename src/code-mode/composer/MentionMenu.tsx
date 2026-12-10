import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeft,
  Braces,
  File,
  FileCode2,
  FileText,
  Folder,
  GitBranch,
  Map,
  MessageSquare,
  ScrollText,
  Server,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';

export interface MentionFile {
  id: string;
  name: string;
  path: string;
}

// Demo fixtures (names from the reference screenshots). The real file
// list arrives via Composer's `files` prop from the data seam.
export const DEMO_FILES: MentionFile[] = [
  { id: 'love', name: 'love.html', path: 'love.html' },
  { id: 'racing', name: 'racing.html', path: 'racing.html' },
  { id: 'htmx-vs-react', name: 'htmx-vs-react.md', path: 'docs/htmx-vs-react.md' },
  { id: 'app', name: 'app.tsx', path: 'src/app.tsx' },
  { id: 'styles', name: 'styles.css', path: 'src/styles.css' },
  { id: 'data', name: 'data.ts', path: 'src/app/data.ts' },
];

interface Category {
  id: string;
  label: string;
  icon: LucideIcon;
}

// @-menu categories per Cursor docs (docs/agent/prompting): files &
// folders, terminals, chats, git diffs, rules, skills, MCP, browser…
export const MENTION_CATEGORIES: Category[] = [
  { id: 'files', label: 'Files', icon: File },
  { id: 'directories', label: 'Directories', icon: Folder },
  { id: 'skills', label: 'Skills', icon: Sparkles },
  { id: 'conversations', label: 'Conversations', icon: MessageSquare },
  { id: 'code', label: 'Code Context Items', icon: Braces },
  { id: 'git', label: 'Git', icon: GitBranch },
  { id: 'mcp', label: 'MCP servers', icon: Server },
  { id: 'rules', label: 'Rules', icon: ScrollText },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'codemaps', label: 'Codemaps', icon: Map },
  { id: 'trigger', label: 'Trigger Workflow', icon: Zap },
];

function fileIcon(name: string): { Icon: LucideIcon; className: string } {
  if (/\.(html|htm)$/i.test(name)) return { Icon: FileCode2, className: 'cm-file-icon-html' };
  if (/\.md$/i.test(name)) return { Icon: FileText, className: 'cm-file-icon-md' };
  return { Icon: File, className: 'cm-file-icon-other' };
}

export default function MentionMenu({
  query,
  files,
  onSelectToken,
}: {
  query: string;
  files: MentionFile[];
  onSelectToken: (token: string) => void;
}) {
  const [drilled, setDrilled] = useState<string | null>(null);
  const q = query.trim().toLowerCase();

  if (drilled === 'files') {
    const rows = q
      ? files.filter((f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q))
      : files;
    return (
      <div className="cm-menu" data-align="left" role="menu" aria-label="Files">
        <button type="button" className="cm-menu-row" onClick={() => setDrilled(null)}>
          <ArrowLeft size={14} aria-hidden />
          <span className="cm-menu-sub">All categories</span>
        </button>
        {rows.map((file) => {
          const { Icon, className } = fileIcon(file.name);
          return (
            <button
              key={file.id}
              type="button"
              className="cm-menu-row"
              role="menuitem"
              onClick={() => onSelectToken(`@${file.name}`)}
            >
              <Icon size={15} className={className} aria-hidden />
              <span>{file.name}</span>
              <span className="cm-menu-fact">{file.path}</span>
            </button>
          );
        })}
        {rows.length === 0 ? <div className="cm-menu-group-label">No files match “{query}”</div> : null}
      </div>
    );
  }

  const categories = q
    ? MENTION_CATEGORIES.filter((c) => c.label.toLowerCase().includes(q))
    : MENTION_CATEGORIES;

  return (
    <div className="cm-menu" data-align="left" role="menu" aria-label="Mentions">
      {categories.map((cat) => {
        const Icon = cat.icon;
        return (
          <button
            key={cat.id}
            type="button"
            className="cm-menu-row"
            role="menuitem"
            onClick={() =>
              cat.id === 'files' ? setDrilled('files') : onSelectToken(`@${cat.label}`)
            }
          >
            <Icon size={15} aria-hidden />
            <span>{cat.label}</span>
          </button>
        );
      })}
      {categories.length === 0 ? (
        <div className="cm-menu-group-label">No categories match “{query}”</div>
      ) : null}
    </div>
  );
}
