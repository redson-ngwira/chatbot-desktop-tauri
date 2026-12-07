// Loaded-instruction legibility (F-09 + F-17 loaded-detail half).
// Per-source states render in place — loaded / skipped / "Needs
// authentication" / failed — grouped global/workspace/task with
// workspace-over-global precedence stated, a loaded-count footer,
// the conditional-rule notice, and a "show exactly what will be
// sent" inspector printing the session chain snapshot's framed
// text + digest. Per-file toggles are sequenced to PLAN F21-T7
// (session enable record writes): when the host wires
// `onToggleSource`, switches render; until then this surface is
// read-only and says so. Never edits a file itself.

import { useEffect, useMemo, useState } from 'react';
import { codeProjectContext } from '../bridge/ports/proposals.ts';
import type { ProjectContext } from '../bridge/shapes/project.ts';
import {
  buildInstructionSnapshot,
  INSTRUCTION_MAX_FILES,
  type InstructionSnapshot,
} from '../session/loop/guidance.ts';
import {
  conditionalNotice, deriveFromContext, deriveInstructionSources, exactTextCandidates,
  groupByScope, instructionStateLabel, loadedCount,
  type InstructionEnables, type InstructionSourceInput,
} from './instructionModel.ts';
import './files.css';

export type LoadProjectContextFn = (args: { root: string }) => Promise<ProjectContext>;

export interface InstructionFilesProps {
  /** Project root for the default bridge loader. */
  root?: string | null;
  loadContext?: LoadProjectContextFn;
  /** Direct context (host/session already fetched it). */
  context?: ProjectContext | null;
  /** Richer producer sources (scope/state/kind known upstream). */
  sources?: readonly InstructionSourceInput[];
  /** Session enable record (P8-9) — disabled sources render skipped. */
  enables?: InstructionEnables;
  /** Session chain snapshot for the exact-text inspector (digest). */
  snapshot?: InstructionSnapshot | null;
  notices?: readonly string[];
  /** F21-T7 seam: wire the session enable write to enable toggles. */
  onToggleSource?(path: string, enabled: boolean): void;
  loading?: boolean;
  error?: string | null;
  onRetry?(): void;
}

export function InstructionFiles(props: InstructionFilesProps) {
  const [fetched, setFetched] = useState<ProjectContext | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [builtText, setBuiltText] = useState<string | null>(null);
  const [builtDigest, setBuiltDigest] = useState<string | null>(null);
  const [showExact, setShowExact] = useState(false);
  const root = props.root ?? null;
  const loadFn: LoadProjectContextFn = props.loadContext ?? codeProjectContext;

  const needsFetch = props.context === undefined && props.sources === undefined && root !== null;

  const refetch = () => {
    if (root === null) return;
    setFetching(true);
    setFetchError(null);
    loadFn({ root }).then((ctx) => {
      setFetched(ctx);
    }).catch((cause: unknown) => {
      setFetchError(cause instanceof Error && cause.message !== ''
        ? cause.message
        : 'Could not load instruction files.');
    }).finally(() => setFetching(false));
  };

  useEffect(() => {
    if (needsFetch) refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFetch, root]);

  const context = props.context ?? fetched;
  const views = useMemo(() => {
    if (props.sources !== undefined) return deriveInstructionSources(props.sources, props.enables ?? {});
    if (context !== null && context !== undefined) return deriveFromContext(context, props.enables ?? {});
    return [];
  }, [context, props.enables, props.sources]);

  const producerNotices = props.notices ?? context?.notices ?? [];
  const notice = conditionalNotice(views, producerNotices);
  const groups = groupByScope(views);
  const count = loadedCount(views);

  // Exact-text inspector rides the session chain builder (caps +
  // SHA-256 digest) over loaded sources only — the same framed
  // text a run would send. A host-supplied snapshot wins.
  const candidates = useMemo(() => exactTextCandidates(views), [views]);
  useEffect(() => {
    if (props.snapshot != null || !showExact) return;
    let alive = true;
    void buildInstructionSnapshot(candidates).then((snap) => {
      if (!alive) return;
      setBuiltText(snap.framedText);
      setBuiltDigest(snap.chainDigest);
    }).catch(() => {
      if (alive) { setBuiltText(null); setBuiltDigest(null); }
    });
    return () => { alive = false; };
  }, [candidates, props.snapshot, showExact]);

  const exactText = props.snapshot != null ? props.snapshot.framedText : builtText;
  const exactDigest = props.snapshot != null ? props.snapshot.chainDigest : builtDigest;
  const busy = fetching || props.loading === true;
  const shownError = props.error ?? fetchError;

  if (busy && views.length === 0) {
    return (
      <div className="cm-files-state" role="status">
        <p>Loading instruction files…</p>
      </div>
    );
  }
  if (shownError != null && shownError !== '' && views.length === 0) {
    return (
      <div className="cm-files-state" role="alert">
        <p>{shownError}</p>
        {props.onRetry !== undefined || needsFetch ? (
          <button type="button" className="cm-files-btn" onClick={() => { props.onRetry?.(); refetch(); }}>
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  if (views.length === 0) {
    return (
      <div className="cm-files-state">
        <p>No instruction files were loaded for this project.</p>
        <p className="cm-files-note">That means no global, workspace or task rules are in context for the next run.</p>
      </div>
    );
  }

  return (
    <section className="cm-instructions" aria-label="Loaded instruction files">
      <p className="cm-files-note">
        Workspace rules override global ones where they conflict; task rules apply to this task.
      </p>
      {notice !== null ? <p className="cm-files-notice" role="status">{notice}</p> : null}
      {producerNotices.filter((n) => n !== notice).map((n) => (
        <p key={n} className="cm-files-note" role="status">{n}</p>
      ))}
      {groups.map((group) => (
        <div key={group.scope} className="cm-instructions-group">
          <h4>{group.label}</h4>
          <ul className="cm-instructions-list">
            {group.sources.map((source) => {
              const disabled = source.state === 'skipped' && source.reason === 'skipped — disabled by you';
              return (
                <li key={`${source.scope}:${source.path}`} className="cm-instructions-row">
                  <span className="cm-instructions-path" title={source.path}>{source.path}</span>
                  <span className="cm-instructions-kind">{source.kind}</span>
                  <span className={`cm-instructions-state cm-instructions-state--${source.state}`}>
                    {instructionStateLabel(source)}
                  </span>
                  {source.truncated ? <span className="cm-instructions-trunc">truncated</span> : null}
                  {props.onToggleSource !== undefined ? (
                    <button type="button" className="cm-files-btn"
                      aria-pressed={!disabled}
                      aria-label={`${disabled ? 'Enable' : 'Disable'} ${source.path}`}
                      onClick={() => props.onToggleSource?.(source.path, disabled)}>
                      {disabled ? 'Enable' : 'Disable'}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <div className="cm-instructions-foot">
        <p role="status">
          Loaded {count} of {views.length} instruction sources
          {` (chain cap ${INSTRUCTION_MAX_FILES} files)`}.
        </p>
        {props.onToggleSource === undefined ? (
          <p className="cm-files-note">Per-file toggles arrive with the session enable record (F21); this list is read-only.</p>
        ) : null}
        <button type="button" className="cm-files-btn" aria-expanded={showExact}
          onClick={() => setShowExact((v) => !v)}>
          {showExact ? 'Hide exactly what will be sent' : 'Show exactly what will be sent'}
        </button>
      </div>
      {showExact ? (
        <div className="cm-instructions-exact">
          {exactDigest !== null ? (
            <p className="cm-files-note">Chain digest (SHA-256): {exactDigest}</p>
          ) : null}
          {exactText !== null && exactText !== '' ? (
            <pre className="cm-instructions-exact-text">{exactText}</pre>
          ) : (
            <p className="cm-files-note" role="status">Building the exact sent text…</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
