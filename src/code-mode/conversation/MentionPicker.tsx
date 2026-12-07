// Anchored inline `@` picker (C-16; combobox model per K2: the
// textarea keeps focus, arrows move a virtual highlight — key
// handling lives in ComposeBox, this file renders + filters).
// Bound to the caret token: Tab/Enter insert at the caret plus one
// separator, Esc dismisses only that token occurrence, focus stays
// at the caret throughout. Bare `@` with an empty query shows the
// Devin-style category menu first (Files / Conversations drill in;
// categories without a live data seam render disabled with reason).

import { useState } from 'react';
import {
  ArrowLeft, Braces, File, Folder, GitBranch, Map, MessageSquare,
  ScrollText, Server, Sparkles, Terminal, Zap,
} from 'lucide-react';
import './menus.css';

export interface MentionItem {
  id: string;
  label: string;
  detail?: string;
  kind?: 'file' | 'path' | 'symbol';
}

/** Display filter as typed (provider ranking is files-folder owned). */
export function filterMentionItems(
  items: readonly MentionItem[], query: string,
): MentionItem[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...items];
  return items.filter((item) =>
    item.label.toLowerCase().includes(q) ||
    (item.detail?.toLowerCase().includes(q) ?? false));
}

export interface MentionCategory {
  id: string;
  label: string;
  icon: 'file' | 'folder' | 'sparkles' | 'message' | 'braces' | 'git' | 'server' | 'scroll' | 'terminal' | 'map' | 'zap';
}

export const MENTION_CATEGORIES: readonly MentionCategory[] = [
  { id: 'files', label: 'Files', icon: 'file' },
  { id: 'directories', label: 'Directories', icon: 'folder' },
  { id: 'skills', label: 'Skills', icon: 'sparkles' },
  { id: 'conversations', label: 'Conversations', icon: 'message' },
  { id: 'code-context', label: 'Code Context Items', icon: 'braces' },
  { id: 'git', label: 'Git', icon: 'git' },
  { id: 'mcp', label: 'MCP servers', icon: 'server' },
  { id: 'rules', label: 'Rules', icon: 'scroll' },
  { id: 'terminal', label: 'Terminal', icon: 'terminal' },
  { id: 'codemaps', label: 'Codemaps', icon: 'map' },
  { id: 'workflows', label: 'Trigger Workflow', icon: 'zap' },
];

function categoryIcon(icon: MentionCategory['icon']) {
  switch (icon) {
    case 'folder': return <Folder size={15} aria-hidden="true" />;
    case 'sparkles': return <Sparkles size={15} aria-hidden="true" />;
    case 'message': return <MessageSquare size={15} aria-hidden="true" />;
    case 'braces': return <Braces size={15} aria-hidden="true" />;
    case 'git': return <GitBranch size={15} aria-hidden="true" />;
    case 'server': return <Server size={15} aria-hidden="true" />;
    case 'scroll': return <ScrollText size={15} aria-hidden="true" />;
    case 'terminal': return <Terminal size={15} aria-hidden="true" />;
    case 'map': return <Map size={15} aria-hidden="true" />;
    case 'zap': return <Zap size={15} aria-hidden="true" />;
    default: return <File size={15} aria-hidden="true" />;
  }
}

export interface MentionPickerProps {
  items: readonly MentionItem[];
  query: string;
  selectedIndex: number;
  onSelect(item: MentionItem): void;
  onHover?(index: number): void;
  /** Pooled-history entries for the Conversations drill (optional). */
  conversations?: readonly MentionItem[];
}

export function MentionPicker(props: MentionPickerProps) {
  const [drill, setDrill] = useState<string | null>(null);
  const querying = props.query.trim() !== '';
  const showCategories = !querying && drill === null;

  const renderItems = (items: readonly MentionItem[], emptyText: string) => {
    const filtered = filterMentionItems(items, props.query);
    if (filtered.length === 0) {
      return <p className="cm-conv-note">{emptyText}</p>;
    }
    const selected = Math.min(props.selectedIndex, filtered.length - 1);
    return filtered.map((item, i) => (
      <button key={item.id} type="button" id={`cm-mention-${i}`}
        role="option" aria-selected={i === selected}
        className={`cm-conv-picker-item${i === selected ? ' cm-conv-selected' : ''}`}
        onMouseEnter={() => props.onHover?.(i)}
        onClick={() => props.onSelect(item)}>
        <span className="cm-conv-picker-label">{item.label}</span>
        {item.detail !== undefined && item.detail !== '' ? (
          <span className="cm-conv-picker-detail">{item.detail}</span>
        ) : null}
      </button>
    ));
  };

  if (showCategories) {
    return (
      <div className="cm-conv-picker" role="listbox" aria-label="Mentions">
        <div className="cm-conv-mention-cats">
          {MENTION_CATEGORIES.map((cat) => {
            const enabled = cat.id === 'files' || cat.id === 'conversations';
            return (
              <button key={cat.id} type="button" className="cm-conv-mention-cat"
                disabled={!enabled}
                title={enabled ? undefined : `${cat.label} not available here yet`}
                onClick={() => setDrill(cat.id)}>
                <span className="cm-conv-mention-cat-icon" aria-hidden="true">{categoryIcon(cat.icon)}</span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const activeDrill = querying ? 'files' : drill;
  const isConversations = activeDrill === 'conversations';
  const list = isConversations ? (props.conversations ?? []) : props.items;
  return (
    <div className="cm-conv-picker" role="listbox" aria-label="Mentions">
      {!querying ? (
        <button type="button" className="cm-conv-mention-back"
          onClick={() => setDrill(null)}>
          <ArrowLeft size={13} aria-hidden="true" /> All categories
        </button>
      ) : null}
      {renderItems(
        list,
        isConversations ? 'No earlier conversations yet' : 'No matching paths',
      )}
    </div>
  );
}
