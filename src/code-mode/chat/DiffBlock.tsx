import type { DiffLine } from '../app/data.ts';

const SIGN: Record<DiffLine['kind'], string> = { add: '+', del: '-', ctx: ' ' };

export default function DiffBlock({ lines }: { lines: DiffLine[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="cm-diff" role="table" aria-label="Diff">
      {lines.map((line, i) => (
        <div key={i} className="cm-diff-line" data-kind={line.kind}>
          <span className="cm-diff-no" aria-hidden>
            {(line.kind === 'del' ? line.oldNo : (line.newNo ?? line.oldNo)) ?? ''}
          </span>
          <span className="cm-diff-sign" aria-hidden>
            {SIGN[line.kind]}
          </span>
          <span>{line.text || ' '}</span>
        </div>
      ))}
    </div>
  );
}
