import { useState, type ReactNode } from 'react';
import {
  Archive, ArrowRightLeft, Check, Columns2, Copy, GitFork, Mail, MailOpen,
  MoreHorizontal, Pencil, Pin, PinOff, Rows2, type LucideIcon,
} from 'lucide-react';
import type { SessionItem } from './data.ts';
import { Button } from '../ui/index.ts';
import './AppbarMenu.css';

export interface AppbarMenuProps {
  session: SessionItem | null;
  onSplit(dir: 'row' | 'col'): void;
  onTogglePin(): void;
  onRename(): void;
  onToggleUnread(): void;
  onFork(): void;
  onArchive(): void;
}

function platformShortcuts(): { splitCol: string; splitRow: string; archive: string } {
  const mac = typeof navigator !== 'undefined'
    && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  return mac
    ? { splitCol: '⌘⇧D', splitRow: '⌘D', archive: '⌘⇧E' }
    : { splitCol: 'Ctrl+Shift+D', splitRow: 'Ctrl+D', archive: 'Ctrl+Shift+E' };
}

function MenuItem({
  icon: Icon, label, shortcut, onClick, chevron = false,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  onClick?: () => void;
  chevron?: boolean;
}) {
  return (
    <button type="button" className="cm-appmenu-item" role="menuitem" onClick={onClick}>
      <Icon size={15} className="cm-appmenu-icon" aria-hidden="true" />
      <span style={{ flex: 1 }}>{label}</span>
      {shortcut ? <span className="cm-appmenu-shortcut">{shortcut}</span> : null}
      {chevron ? <span className="cm-appmenu-shortcut" aria-hidden="true">›</span> : null}
    </button>
  );
}

/**
 * Chat overflow menu (screenshot 01_03_49): split actions, pin/rename/
 * unread/fork, Move-to and Copy submenus, Archive. Session mutations
 * act on the mock-backed data source in this preview wave.
 */
export default function AppbarMenu({
  session, onSplit, onTogglePin, onRename, onToggleUnread, onFork, onArchive,
}: AppbarMenuProps) {
  const [open, setOpen] = useState(false);
  const [submenu, setSubmenu] = useState<'move' | 'copy' | null>(null);
  const [copied, setCopied] = useState(false);
  const keys = platformShortcuts();

  const close = () => {
    setOpen(false);
    setSubmenu(null);
  };

  const act = (fn: () => void) => () => {
    fn();
    close();
  };

  const copySessionId = () => {
    if (!session) return;
    try {
      void navigator.clipboard?.writeText(session.id);
    } catch {
      /* clipboard unavailable in this webview; still show the check */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  let submenuPanel: ReactNode = null;
  if (submenu === 'move') {
    submenuPanel = (
      <div className="cm-appmenu-submenu" role="menu" aria-label="Move to">
        <p className="cm-appmenu-submuted">No destinations available</p>
        <p className="cm-appmenu-submuted">No compatible environments are currently available</p>
      </div>
    );
  } else if (submenu === 'copy') {
    submenuPanel = (
      <div className="cm-appmenu-submenu" role="menu" aria-label="Copy">
        <button
          type="button"
          className="cm-appmenu-item"
          role="menuitem"
          onClick={copySessionId}
        >
          <Copy size={15} className="cm-appmenu-icon" aria-hidden="true" />
          <span style={{ flex: 1 }}>Copy session ID</span>
          {copied ? <Check size={14} aria-hidden="true" /> : null}
        </button>
      </div>
    );
  }

  return (
    <span className="cm-appmenu-wrap">
      {open ? (
        <button
          type="button"
          className="cm-set-menu-backdrop"
          aria-label="Close chat actions"
          onClick={close}
        />
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        aria-label="Chat actions"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!session}
        title={session ? 'Chat actions' : 'No active chat'}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal size={15} />
      </Button>
      {open && session ? (
        <div className="cm-appmenu" role="menu" aria-label="Chat actions">
          <MenuItem
            icon={Rows2}
            label="Split Down"
            shortcut={keys.splitCol}
            onClick={act(() => onSplit('col'))}
          />
          <MenuItem
            icon={Columns2}
            label="Split Right"
            shortcut={keys.splitRow}
            onClick={act(() => onSplit('row'))}
          />
          <div className="cm-appmenu-divider" aria-hidden="true" />
          <MenuItem
            icon={session.pinned ? PinOff : Pin}
            label={session.pinned ? 'Unpin' : 'Pin'}
            onClick={act(onTogglePin)}
          />
          <MenuItem icon={Pencil} label="Rename" onClick={act(onRename)} />
          <MenuItem
            icon={session.unread ? MailOpen : Mail}
            label={session.unread ? 'Mark as Read' : 'Mark as Unread'}
            onClick={act(onToggleUnread)}
          />
          <div className="cm-appmenu-divider" aria-hidden="true" />
          <MenuItem icon={GitFork} label="Fork" onClick={act(onFork)} />
          <span
            className="cm-appmenu-subwrap"
            onMouseEnter={() => setSubmenu('move')}
            onMouseLeave={() => setSubmenu(null)}
          >
            <MenuItem icon={ArrowRightLeft} label="Move to" chevron />
            {submenu === 'move' ? submenuPanel : null}
          </span>
          <span
            className="cm-appmenu-subwrap"
            onMouseEnter={() => setSubmenu('copy')}
            onMouseLeave={() => setSubmenu(null)}
          >
            <MenuItem icon={Copy} label="Copy" chevron />
            {submenu === 'copy' ? submenuPanel : null}
          </span>
          <div className="cm-appmenu-divider" aria-hidden="true" />
          <MenuItem
            icon={Archive}
            label="Archive"
            shortcut={keys.archive}
            onClick={act(onArchive)}
          />
        </div>
      ) : null}
    </span>
  );
}
