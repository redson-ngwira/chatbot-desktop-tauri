import { useMemo, useState } from 'react';
import { diffLines, MAX_RENDERED_LINES, splitLines } from './diffLines';
import type { DiffLine, DiffLineKind } from './diffLines';

export { diffLines, MAX_DIFF_CELLS, MAX_RENDERED_LINES } from './diffLines';
export type { DiffLine, DiffLineKind, LineDiff } from './diffLines';

export interface DiffViewProps {
  /** Previous document text. Ignored (treated as empty) when `created`. */
  before: string;
  /** Proposed document text. */
  after: string;
  /** The file does not exist yet: every `after` line is an addition. */
  created?: boolean;
  /** Unchanged lines kept visible around each change. Default 3. */
  contextLines?: number;
  /** Render cap; rows beyond it are replaced by an omission note. */
  maxLines?: number;
  ariaLabel?: string;
}

type VisibleRow =
  | { type: 'line'; line: DiffLine }
  | { type: 'ellipsis'; count: number };

const DIFF_SIGN: Record<DiffLineKind, string> = {
  context: ' ',
  add: '+',
  remove: '-',
};

export default function DiffView({
  before,
  after,
  created = false,
  contextLines = 3,
  maxLines = MAX_RENDERED_LINES,
  ariaLabel = 'Diff',
}: DiffViewProps) {
  const [showAll, setShowAll] = useState(false);
  const diff = useMemo(
    () => diffLines(created ? '' : before, after),
    [before, after, created],
  );

  const hasChanges = diff.additions > 0 || diff.deletions > 0;
  const radius =
    Number.isFinite(contextLines) && contextLines > 0 ? Math.floor(contextLines) : 0;

  const rows = useMemo<VisibleRow[]>(() => {
    if (!hasChanges || showAll || !Number.isFinite(contextLines)) {
      return diff.lines.map((line) => ({ type: 'line', line }));
    }
    const keep = new Array<boolean>(diff.lines.length).fill(false);
    diff.lines.forEach((line, index) => {
      if (line.kind === 'context') return;
      for (let k = Math.max(0, index - radius); k <= Math.min(diff.lines.length - 1, index + radius); k++) {
        keep[k] = true;
      }
    });
    const visible: VisibleRow[] = [];
    let hidden = 0;
    diff.lines.forEach((line, index) => {
      if (keep[index]) {
        if (hidden > 0) {
          visible.push({ type: 'ellipsis', count: hidden });
          hidden = 0;
        }
        visible.push({ type: 'line', line });
      } else {
        hidden++;
      }
    });
    if (hidden > 0) visible.push({ type: 'ellipsis', count: hidden });
    return visible;
  }, [diff, hasChanges, showAll, contextLines, radius]);

  const hiddenCount = rows.reduce(
    (total, row) => total + (row.type === 'ellipsis' ? row.count : 0),
    0,
  );
  const rendered = rows.slice(0, Math.max(0, maxLines));
  const omitted = rows.length - rendered.length;

  if (!hasChanges) {
    return (
      <p className="cn-diff__empty" role="status">
        {created && after === ''
          ? 'New file (empty).'
          : diff.lines.length === 0
            ? 'No lines.'
            : 'No textual changes.'}
      </p>
    );
  }

  return (
    <div
      className="cn-diff"
      aria-label={`${ariaLabel}: ${diff.additions} added, ${diff.deletions} removed`}
    >
      {(created || diff.capped || omitted > 0) && (
        <p className="cn-diff__meta" role="status">
          {created && 'New file. '}
          {diff.capped && 'Large change shown as a full replacement. '}
          {omitted > 0 && `${omitted} more rows omitted. `}
        </p>
      )}
      <div className="cn-diff__body">
        {rendered.map((row, index) =>
          row.type === 'ellipsis' ? (
            <div key={`ellipsis-${index}`} className="cn-diff__line cn-diff__line--ellipsis">
              <span className="cn-diff__sign" aria-hidden>
                ⋯
              </span>
              <span className="cn-diff__no" aria-hidden />
              <span className="cn-diff__no" aria-hidden />
              <span className="cn-diff__text">{row.count} unchanged lines</span>
            </div>
          ) : (
            <div
              key={`${row.line.oldLineNo ?? ''}:${row.line.newLineNo ?? ''}:${index}`}
              className={`cn-diff__line cn-diff__line--${row.line.kind}`}
            >
              <span className="cn-diff__sign" aria-hidden>
                {DIFF_SIGN[row.line.kind]}
              </span>
              <span className="cn-diff__no" aria-hidden>
                {row.line.oldLineNo ?? ''}
              </span>
              <span className="cn-diff__no" aria-hidden>
                {row.line.newLineNo ?? ''}
              </span>
              <span className="cn-diff__text">{row.line.text || ' '}</span>
            </div>
          ),
        )}
      </div>
      {hiddenCount > 0 && !showAll && (
        <button
          type="button"
          className="cn-diff__show-all"
          onClick={() => setShowAll(true)}
        >
          Show all {hiddenCount} unchanged lines
        </button>
      )}
    </div>
  );
}

export interface PatchViewProps {
  /** Unified-diff patch text (e.g. a `GitFile.patch` from the bridge). */
  patch: string;
  maxLines?: number;
}

type PatchLineKind = DiffLineKind | 'meta';

/**
 * Verbatim renderer for an existing unified-diff patch (git files). Unlike
 * `DiffView` this does no diffing: `@@`/`---`/`+++`/`diff --git`/`index`
 * lines are meta, `+`/`-` lines are additions/removals, everything else is
 * context. Line numbers are not reconstructed from `@@` headers.
 */
export function PatchView({ patch, maxLines = MAX_RENDERED_LINES }: PatchViewProps) {
  const { patchLines, omitted } = useMemo(() => {
    if (patch === '') return { patchLines: [], omitted: 0 };
    const all = splitLines(patch);
    const shown = all.slice(0, Math.max(0, maxLines)).map((text) => {
      const kind: PatchLineKind =
        text.startsWith('+++') ||
        text.startsWith('---') ||
        text.startsWith('@@') ||
        text.startsWith('diff --git') ||
        text.startsWith('index ')
          ? 'meta'
          : text.startsWith('+')
            ? 'add'
            : text.startsWith('-')
              ? 'remove'
              : 'context';
      return { kind, text };
    });
    return { patchLines: shown, omitted: all.length - shown.length };
  }, [patch, maxLines]);

  if (patchLines.length === 0) return null;

  return (
    <div className="cn-diff cn-diff--patch" aria-label="Patch">
      {omitted > 0 && (
        <p className="cn-diff__meta" role="status">
          {omitted} more rows omitted.
        </p>
      )}
      <div className="cn-diff__body">
        {patchLines.map((line, index) => (
          <div
            key={index}
            className={`cn-diff__line cn-diff__line--${line.kind}`}
          >
            <span className="cn-diff__sign" aria-hidden>
              {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
            </span>
            <span className="cn-diff__no" aria-hidden />
            <span className="cn-diff__no" aria-hidden />
            <span className="cn-diff__text">{line.text || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
