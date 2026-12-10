import { useState } from 'react';
import {
  CodeXml, FileCode2, FileText, Hash, MoreHorizontal, Settings,
} from 'lucide-react';
import type { ChangedFile } from '../app/data.ts';
import { parseStat, sumFileStats } from './diffStat.ts';
import './toolCall.css';

export interface FilesChangedCardProps {
  files: ChangedFile[];
  /** Opens the Changes review pane (wired by the app host when present). */
  onReview?: () => void;
  onOpenFile?: (path: string) => void;
}

function fileIcon(path: string) {
  if (/\.(ya?ml|toml)$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--yaml' };
  if (/\.example$|^\.env/i.test(path)) return { Icon: Settings, cls: 'cm-fc-icon cm-fc-icon--env' };
  if (/\.html?$/i.test(path)) return { Icon: CodeXml, cls: 'cm-fc-icon cm-fc-icon--html' };
  if (/\.css$/i.test(path)) return { Icon: Hash, cls: 'cm-fc-icon cm-fc-icon--css' };
  if (/\.m?js$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--js' };
  if (/\.md$/i.test(path)) return { Icon: FileText, cls: 'cm-fc-icon cm-fc-icon--md' };
  if (/\.py$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--py' };
  return { Icon: FileText, cls: 'cm-fc-icon' };
}

const INITIAL_ROWS = 4;

/**
 * Turn-summary card (Cursor screenshots 00_08_03+): "20 Files Changed"
 * with a Review action, per-file stats right-aligned, and a collapsed
 * tail ("Show 16 more") that expands in place. Stats render only from
 * the payload stat strings — nothing is invented here.
 */
export default function FilesChangedCard({ files, onReview, onOpenFile }: FilesChangedCardProps) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? files : files.slice(0, INITIAL_ROWS);
  const remaining = files.length - shown.length;
  // Quantitative turn totals, only when every file stat parses
  // (sumFileStats marks partial sums incomplete — never shown).
  const totals = sumFileStats(files);
  const showTotals = totals?.complete === true && (totals.add > 0 || totals.del > 0);

  return (
    <div
      className="cm-files-changed"
      aria-label={files.length === 1 ? '1 file changed' : `${files.length} files changed`}
    >
      <div className="cm-fc-head">
        <span className="cm-fc-title">
          {files.length} File{files.length === 1 ? '' : 's'} Changed
          {showTotals && totals ? (
            <span
              className="cm-fc-totals"
              aria-label={`total +${totals.add} -${totals.del}`}
            >
              {totals.add > 0 ? <span className="cm-tool-stat-add">+{totals.add}</span> : null}
              {totals.del > 0 ? <span className="cm-tool-stat-del">-{totals.del}</span> : null}
            </span>
          ) : null}
        </span>
        {onReview ? (
          <button type="button" className="cm-fc-review" onClick={onReview}>
            Review
          </button>
        ) : null}
      </div>
      <ul className="cm-fc-list">
        {shown.map((file) => {
          const { Icon, cls } = fileIcon(file.path);
          const stat = parseStat(file.stat);
          const content = (
            <>
              <Icon size={13} className={cls} aria-hidden />
              <span className="cm-fc-path">{file.path}</span>
              {stat?.add ? <span className="cm-tool-stat-add">{stat.add}</span> : null}
              {stat?.del ? <span className="cm-tool-stat-del">{stat.del}</span> : null}
            </>
          );
          return (
            <li key={file.path}>
              {onOpenFile ? (
                <button type="button" className="cm-fc-row cm-fc-file-button"
                  onClick={() => onOpenFile(file.path)} title={file.path}>
                  {content}
                </button>
              ) : <div className="cm-fc-row">{content}</div>}
            </li>
          );
        })}
      </ul>
      {files.length > INITIAL_ROWS ? (
        <button
          type="button"
          className="cm-fc-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <MoreHorizontal size={13} aria-hidden />
          {expanded ? 'Show fewer files' : `Show ${remaining} more`}
        </button>
      ) : null}
    </div>
  );
}
