// Project search panel (F9 now: SE-01..09, SE-15/16 literal core).
// Content search only — path-list finding stays QuickOpen's separate
// control (SE-09). Proposed badges come solely from host payload
// flags over a real overlay (task-bound account); disk-only is
// labelled when no task is bound (SE-01). Regex renders
// disabled-with-reason (RP-U20/F22); Structural/Ranked are absent
// until the backend advertises them (SE-11/17). File open is an
// injected seam — parent composition wires the editor; no raw invoke.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { codeProjectMatches } from '../bridge/ports/projects.ts';
import type { SearchMatch, SearchMode } from '../bridge/shapes/project.ts';
import {
  EXCLUSION_POLICY_LINE, LITERAL_SEMANTICS_LINE, RETAINED_PAGE_MAX,
  deriveFooters, groupMatchesByFile, limitGroupedHits, modeCapability,
  parseIncludeInput, scopeLabel, validateLiteralQuery, visibleModes,
} from './SearchResults.ts';
import { SearchSession, type SearchFn } from './SearchSession.ts';
import './search.css';

export interface ProjectSearchPanelProps {
  /** Project root; null/empty renders the open-a-project state. */
  root: string | null;
  /** Task/account scope. Non-empty = task bound, overlay searched. */
  account?: string | null;
  /** Injected in tests; defaults to bridge `code_project_matches`. */
  search?: SearchFn;
  /** Parent-wired editor open for a hit (path + line/col from payload). */
  onOpenResult?(match: SearchMatch): void;
  /** Parent-wired open for a backend-supplied spill file (SE-07). */
  onOpenPath?(path: string): void;
  /** Host-cancel seam when the bridge gains one; Stop always guards locally. */
  onCancelSearch?(): void;
}

const RENDER_PAGE = 100;

export function ProjectSearchPanel(props: ProjectSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [includeText, setIncludeText] = useState('');
  const mode: SearchMode = 'literal';
  const [visibleLimit, setVisibleLimit] = useState(RENDER_PAGE);

  const sessionRef = useRef<SearchSession | null>(null);
  if (sessionRef.current === null) {
    sessionRef.current = new SearchSession({
      search: props.search ?? ((args) => codeProjectMatches(args)),
      ...(props.onCancelSearch !== undefined ? { onCancel: props.onCancelSearch } : {}),
    });
  }
  const session = sessionRef.current;
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { payload, status } = state;

  const root = props.root ?? '';
  const taskBound = props.account != null && props.account !== '';
  // SE-15, synchronous half: never render a payload under a scope it
  // was not queried for, even before the setScope effect below runs.
  const currentAccount = taskBound ? props.account : undefined;
  const scopeMatches = state.scope !== null && state.scope.root === root
    && (state.scope.account ?? undefined) === currentAccount;
  const visiblePayload = scopeMatches ? payload : null;
  useEffect(() => {
    session.setScope({ root, account: props.account ?? undefined });
  }, [session, root, props.account]);

  useEffect(() => { setVisibleLimit(RENDER_PAGE); }, [payload]);

  const include = useMemo(() => parseIncludeInput(includeText), [includeText]);
  const queryError = query === '' ? null : validateLiteralQuery(query);
  const groups = useMemo(
    () => (visiblePayload !== null ? groupMatchesByFile(visiblePayload.matches) : []),
    [visiblePayload],
  );
  const page = useMemo(() => limitGroupedHits(groups, visibleLimit), [groups, visibleLimit]);
  const footers = useMemo(
    () => (visiblePayload !== null ? deriveFooters(visiblePayload) : null),
    [visiblePayload],
  );
  const regexCap = modeCapability('regex');
  const canSubmit = root !== '' && query.trim() !== '' && queryError === null && include.error === null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    void session.search({
      scope: { root, account: props.account ?? undefined },
      query, mode,
      ...(include.patterns.length > 0 ? { include: include.patterns } : {}),
    });
  };

  return (
    <section className="cm-search" aria-label="Project search">
      <form className="cm-search-form" onSubmit={submit}>
        <div className="cm-search-row">
          <label className="cm-search-sr" htmlFor="cm-search-query">Search project content</label>
          <input id="cm-search-query" className="cm-search-input" placeholder="Search in project…"
            value={query} autoFocus={root !== ''}
            onChange={(e) => setQuery(e.target.value)} />
          <span className="cm-search-seg" role="group" aria-label="Search mode">
            {visibleModes().map((cap) => (
              <button key={cap.id} type="button"
                className={`cm-search-btn${cap.id === mode ? ' cm-search-btn--active' : ''}`}
                aria-pressed={cap.id === mode}
                disabled={cap.state !== 'available'}
                title={cap.reason ?? cap.label}>
                {cap.label}{cap.state !== 'available' ? ' — F22' : ''}
              </button>
            ))}
          </span>
          {status === 'searching' ? (
            <button type="button" className="cm-search-btn" onClick={() => session.cancel()}>
              Stop search
            </button>
          ) : (
            <button type="submit" className="cm-search-btn cm-search-btn--primary" disabled={!canSubmit}>
              Search
            </button>
          )}
        </div>
        <div className="cm-search-row">
          <label className="cm-search-sr" htmlFor="cm-search-include">Include filter</label>
          <input id="cm-search-include" className="cm-search-input cm-search-input--include"
            placeholder="Include filter: *.rs, src/** (optional)"
            value={includeText} onChange={(e) => setIncludeText(e.target.value)} />
        </div>
      </form>

      <p className="cm-search-semantics">{LITERAL_SEMANTICS_LINE}</p>
      <p className="cm-search-scope" title={root}>
        Scope: {root !== '' ? root : 'no project open'} · {scopeLabel(taskBound)}
        {taskBound ? '' : ' (no task bound)'}
      </p>
      {regexCap.reason !== undefined ? (
        <p className="cm-search-note">{regexCap.reason}</p>
      ) : null}
      {queryError !== null ? <p className="cm-search-alert" role="alert">{queryError}</p> : null}
      {include.error !== null ? <p className="cm-search-alert" role="alert">{include.error}</p> : null}
      {include.error === null && include.patterns.length > 0 ? (
        <p className="cm-search-note">
          Searching only: {include.patterns.join(', ')} — the include filter shrinks the
          scanned set before caps bind; no index is built.
        </p>
      ) : null}

      {root === '' ? (
        <p className="cm-search-note" role="status">Open a project folder to search its files.</p>
      ) : null}
      {status === 'searching' ? <p className="cm-search-note" role="status">Searching…</p> : null}
      {status === 'cancelled' ? (
        <p className="cm-search-note" role="status">Search cancelled — no results shown.</p>
      ) : null}
      {status === 'stale' ? (
        <p className="cm-search-note" role="status">
          Results discarded — the project/task scope changed. Search again under “{scopeLabel(taskBound)}”.
        </p>
      ) : null}
      {status === 'error' && state.error !== null ? (
        <p className="cm-search-alert" role="alert">{state.error}</p>
      ) : null}
      {status === 'done' && visiblePayload !== null && visiblePayload.matches.length === 0 ? (
        <p className="cm-search-note" role="status">
          No matches for “{state.query}” in the searched set.
        </p>
      ) : null}

      {visiblePayload !== null && page.groups.length > 0 ? (
        <div className="cm-search-results" aria-label="Search results">
          {page.groups.map((group) => (
            <div key={group.path} className="cm-search-group">
              <p className="cm-search-group-head">
                <span className="cm-search-path">{group.path}</span>
                <span className="cm-search-count">
                  {group.matches.length} hit{group.matches.length === 1 ? '' : 's'}
                </span>
              </p>
              {group.matches.map((match, hitIndex) => (
                <button key={`${match.path}:${match.line}:${match.column}:${hitIndex}`}
                  type="button" className="cm-search-hit"
                  disabled={props.onOpenResult === undefined}
                  title={props.onOpenResult === undefined
                    ? 'Open is wired by the workspace (editor seam).'
                    : `Open ${match.path}:${match.line}`}
                  onClick={() => props.onOpenResult?.(match)}>
                  <span className="cm-search-loc">{match.line}:{match.column}</span>
                  <span className="cm-search-excerpt">{match.excerpt}</span>
                  {match.proposed ? <span className="cm-search-badge">[proposed]</span> : null}
                </button>
              ))}
            </div>
          ))}
          {page.hasMore ? (
            <button type="button" className="cm-search-btn" onClick={() => setVisibleLimit((n) => n + RENDER_PAGE)}>
              Show more ({page.shown} of {page.retained} retained shown)
            </button>
          ) : null}
        </div>
      ) : null}

      {footers !== null && visiblePayload !== null ? (
        <div className="cm-search-footers">
          <p>{footers.summaryLine} · retained page {RETAINED_PAGE_MAX} max</p>
          {footers.omittedLine !== null ? <p>{footers.omittedLine}</p> : null}
          {footers.limitedLine !== null ? <p>{footers.limitedLine}</p> : null}
          {footers.partialLine !== null ? <p>{footers.partialLine}</p> : null}
          {footers.spillLine !== null ? (
            <p>{footers.spillLine}
              {footers.spillPath !== null && props.onOpenPath !== undefined ? (
                <> <button type="button" className="cm-search-btn"
                  onClick={() => props.onOpenPath?.(footers.spillPath as string)}>Open</button></>
                ) : null}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="cm-search-footers cm-search-exclusion">{EXCLUSION_POLICY_LINE}</p>
    </section>
  );
}
