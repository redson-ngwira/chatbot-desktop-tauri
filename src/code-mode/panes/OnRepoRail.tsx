import {
  ArrowLeftRight, FileText, Globe, MessageCircle, Palette, Terminal,
} from 'lucide-react';
import type { PaneKind } from './paneModel.ts';
import './panes-extra.css';

const RAIL_ITEMS: { kind: PaneKind; label: string; Icon: typeof FileText }[] = [
  { kind: 'files', label: 'Files', Icon: FileText },
  { kind: 'diff', label: 'Changes', Icon: ArrowLeftRight },
  { kind: 'terminal', label: 'Terminal', Icon: Terminal },
  { kind: 'browser', label: 'Browser', Icon: Globe },
  { kind: 'canvas', label: 'Canvas', Icon: Palette },
  { kind: 'sidechat', label: 'Side Chat', Icon: MessageCircle },
];

/**
 * "On <repo>" pane-opener rail (screenshots 00_43_24+): sits at the
 * top-right of the chat column while no right pane is open. Each row
 * opens that pane kind in the right column.
 */
export default function OnRepoRail({
  folderName, onOpen,
}: {
  folderName: string;
  onOpen(kind: PaneKind): void;
}) {
  return (
    <nav className="rp-rail" aria-label="Open pane">
      {folderName.trim() !== '' ? (
        <span className="rp-rail-head">On {folderName}</span>
      ) : null}
      {RAIL_ITEMS.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          type="button"
          className="rp-rail-item"
          onClick={() => onOpen(kind)}
        >
          <Icon size={14} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
