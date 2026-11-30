import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { GitFile } from '../types';

export default function DiffFile({ file }: { file: GitFile }) {
  const [open, setOpen] = useState(true);
  const lines = file.patch.split('\n');
  return (
    <article className="code-diff-file">
      <header>
        <button onClick={() => setOpen(!open)} aria-label="Toggle diff">
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        <span className="code-diff-path">{file.path}</span>
        {file.status === '??' && <i className="code-diff-dot" title="Untracked" />}
        <span className="code-diff-stats">
          <b>+{file.additions}</b> <em>-{file.deletions}</em>
        </span>
      </header>
      {open && (
        <pre className="code-diff-body">
          {lines.map((line, index) => {
            const kind = line.startsWith('+')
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
