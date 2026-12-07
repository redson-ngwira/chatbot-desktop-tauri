import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight, Columns2, ExternalLink, FileCode2, FileDiff, FileText, GitPullRequest,
  Globe, ListChecks, MessageCircle, MoreHorizontal, Palette, Plus,
  SquareArrowOutUpRight, Terminal, X,
} from 'lucide-react';
import type { PaneKind, PaneTab } from './paneModel.ts';
import './panes.css';
import './browser.css';

const KIND_ICON: Record<PaneKind, typeof FileCode2> = {
  editor: FileCode2,
  diff: FileDiff,
  terminal: Terminal,
  browser: Globe,
  plan: ListChecks,
  sidechat: MessageCircle,
  files: FileText,
  canvas: Palette,
  pulls: GitPullRequest,
};

/** New-tab menu entries (Cursor new-tab menu kinds, in capture order). */
const NEW_TAB_ITEMS: { kind: PaneKind; label: string; icon: typeof FileText }[] = [
  { kind: 'files', label: 'Files', icon: FileText },
  { kind: 'diff', label: 'Changes', icon: ArrowLeftRight },
  { kind: 'terminal', label: 'Terminal', icon: Terminal },
  { kind: 'browser', label: 'Browser', icon: Globe },
  { kind: 'canvas', label: 'Canvas', icon: Palette },
  { kind: 'pulls', label: 'Pull Requests', icon: GitPullRequest },
  { kind: 'sidechat', label: 'Side Chat', icon: MessageCircle },
];

export interface PaneTabsProps {
  tabs: PaneTab[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onNewTab?: () => void;
  /** When present, the + button opens a kind menu calling this per pick. */
  onNewTabKind?: (kind: PaneKind) => void;
  onSplit?: () => void;
  onExternal?: () => void;
}

/** Right-pane tab strip: pills, hover close, overflow menu, pane actions. */
export function PaneTabs({
  tabs, activeId, onSelect, onClose, onCloseOthers, onNewTab, onNewTabKind, onSplit, onExternal,
}: PaneTabsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [newTabOpen, setNewTabOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const newTabRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !newTabOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (newTabRef.current && !newTabRef.current.contains(target)) setNewTabOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setNewTabOpen(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, newTabOpen]);

  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <div className="rp-tabs" role="tablist" aria-label="Open panes">
      <div className="rp-tab-list">
        {tabs.map((tab) => {
          const Icon = KIND_ICON[tab.kind];
          const isActive = tab.id === activeId;
          return (
            <div
              key={tab.id}
              className={`rp-tab${isActive ? ' is-active' : ''}`}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(tab.id); } }}
            >
              <Icon aria-hidden />
              <span className="rp-tab-label">{tab.label}</span>
              {tab.dirty && <span className="rp-tab-dot" aria-label="Unsaved changes" />}
              <button
                type="button"
                className="rp-tab-close"
                aria-label={`Close ${tab.label}`}
                onClick={(e) => { e.stopPropagation(); onClose(tab.id); }}
              >
                <X aria-hidden />
              </button>
            </div>
          );
        })}
        {onNewTabKind ? (
          <div className="brw-menu-wrap" ref={newTabRef}>
            <button
              type="button"
              className="rp-icon-btn"
              aria-label="New tab"
              title="New tab"
              aria-haspopup="menu"
              aria-expanded={newTabOpen}
              onClick={() => setNewTabOpen((v) => !v)}
            >
              <Plus aria-hidden />
            </button>
            {newTabOpen && (
              <div className="brw-menu brw-menu--left" role="menu" aria-label="New tab">
                {NEW_TAB_ITEMS.map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      role="menuitem"
                      className="brw-menu-item"
                      onClick={() => { setNewTabOpen(false); onNewTabKind(item.kind); }}
                    >
                      <ItemIcon aria-hidden />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="rp-icon-btn"
            aria-label="New tab"
            title="New tab"
            onClick={onNewTab}
            disabled={!onNewTab}
          >
            <Plus aria-hidden />
          </button>
        )}
      </div>

      <div className="rp-tabs-actions">
        <button type="button" className="rp-icon-btn" aria-label="Split pane" title="Split pane" onClick={onSplit} disabled={!onSplit}>
          <Columns2 aria-hidden />
        </button>
        <button type="button" className="rp-icon-btn" aria-label="Open in external window" title="Open externally" onClick={onExternal} disabled={!onExternal}>
          <ExternalLink aria-hidden />
        </button>
        <button
          type="button"
          className="rp-icon-btn"
          aria-label="Pop out pane"
          title="Pop-out isn't available yet"
          disabled
        >
          <SquareArrowOutUpRight aria-hidden />
        </button>
        <div ref={menuRef}>
          <button
            type="button"
            className="rp-icon-btn"
            aria-label="Pane tab options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            disabled={!active}
          >
            <MoreHorizontal aria-hidden />
          </button>
          {menuOpen && active && (
            <div className="rp-menu" role="menu">
              <button
                type="button" role="menuitem"
                onClick={() => { setMenuOpen(false); onClose(active.id); }}
              >
                Close tab
              </button>
              <button
                type="button" role="menuitem"
                disabled={tabs.length < 2}
                onClick={() => { setMenuOpen(false); onCloseOthers(active.id); }}
              >
                Close others
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
