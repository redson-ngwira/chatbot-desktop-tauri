import { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2, Minus, Plus } from 'lucide-react';
import type { GitFile } from '../types';

export default function DiffFile({
  file,
  onOpen,
  staged,
  disabled,
  onToggleStage,
}: {
  file: GitFile;
  onOpen: (path: string) => void;
  staged: boolean;
  disabled: boolean;
  onToggleStage: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const lines = file.patch.split('\n');
  return (
    <article className="code-diff-file">
      <header>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={`Toggle diff for ${file.path}`}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <span className="code-diff-path">{file.path}</span>
        {file.status === '??' && <i className="code-diff-dot" title="Untracked" />}
        {!file.patch.includes('+++ /dev/null') && (
          <button type="button" onClick={() => onOpen(file.path)} aria-label={`Open ${file.path}`}>
            <FileCode2 size={15} aria-hidden />
          </button>
        )}
        <button type="button" disabled={disabled}
          aria-label={`${staged ? 'Unstage' : 'Stage'} ${file.path}`}
          title={staged ? 'Unstage file' : 'Stage file'}
          onClick={() => onToggleStage(file.path)}>
          {staged ? <Minus size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
        </button>
        <span className="code-diff-stats">
          <b>+{file.additions}</b> <em>-{file.deletions}</em>
        </span>
      </header>
      {open && !file.patch && (
        <p className="code-review-empty">A text diff is unavailable for this file.</p>
      )}
      {open && file.patch && (
        <pre className="code-diff-body">
          {lines.map((line, index) => {
            const kind =
              line.startsWith('+++') || line.startsWith('---')
                ? ' meta'
                : line.startsWith('+')
                  ? ' added'
                  : line.startsWith('-')
                    ? ' removed'
                    : line.startsWith('@@')
                      ? ' meta'
                      : '';
            return (
              <span key={index} className={`code-diff-line${kind}`}>
                {line || ' '}
              </span>
            );
          })}
        </pre>
      )}
    </article>
  );
}
