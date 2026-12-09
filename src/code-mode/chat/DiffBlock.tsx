import type { DiffLine } from '../app/data.ts';
import { highlightHunkLines } from '../panes/codeHighlight.ts';

const SIGN: Record<DiffLine['kind'], string> = { add: '+', del: '-', ctx: ' ' };

export default function DiffBlock({ lines, path }: { lines: DiffLine[]; path?: string }) {
  if (lines.length === 0) return null;
  // Token colours from panes/codeHighlight when the row target
  // names a file (add/del sides tokenised separately there);
  // unknown targets render the plain line text as before.
  const toks = path ? highlightHunkLines(lines, path) : null;
  return (
    <div className="cm-diff" role="table" aria-label="Diff">
      {lines.map((line, i) => {
        const lineToks = toks?.[i];
        return (
          <div key={i} className="cm-diff-line" data-kind={line.kind}>
            <span className="cm-diff-no" aria-hidden>
              {(line.kind === 'del' ? line.oldNo : (line.newNo ?? line.oldNo)) ?? ''}
            </span>
            <span className="cm-diff-sign" aria-hidden>
              {SIGN[line.kind]}
            </span>
            <span>
              {lineToks && lineToks.length > 0
                ? lineToks.map((tok, j) => (
                    <span key={j} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
                  ))
                : (line.text || ' ')}
            </span>
          </div>
        );
      })}
    </div>
  );
}
