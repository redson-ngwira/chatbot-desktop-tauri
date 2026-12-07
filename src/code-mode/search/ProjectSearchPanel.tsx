// Project search panel (F9 literal core SE-01..09/SE-15/16 + F22
// mode activation SE-10/11/13/17). Content search only — path-list
// finding stays QuickOpen's separate control (SE-09). Proposed
// badges come solely from host payload flags over a real overlay
// (task-bound account); disk-only is labelled when no task is bound
// (SE-01). Modes are capability-gated from the backend advertisement
// (SearchModes.ts): regex selectable now (RP-U20), structural only
// with the pinned grammar advertised (RP-U21), Ranked + Delete-index
// only when BM25 advertised (RP-U19); LSP actions render their named
// unavailable state until RP-U25 is advertised + injected (SE-13).
// File open / LSP / index-delete are injected seams; no raw invoke.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { codeProjectMatches } from '../bridge/ports/projects.ts';
import type { SearchMatch } from '../bridge/shapes/project.ts';
import {
  EXCLUSION_POLICY_LINE, RETAINED_PAGE_MAX,
  deriveFooters, groupMatchesByFile, limitGroupedHits,
  parseIncludeInput, scopeLabel, visibleModes,
  type SearchModeId,
} from './SearchResults.ts';
import {
  capabilityOf, deriveModeCapabilities, semanticsLineForMode, validateModeQuery,
} from './SearchModes.ts';
import {
  LSP_OPS, LSP_OP_LABELS, LSP_UNAVAILABLE_REASON, lspAvailability,
  lspResultLine, requestLspNavigation, type LspRequestFn,
} from './LspNavigation.ts';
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
  /** RP-U25 LSP host seam (SE-13); absent = named unavailable state. */
  lsp?: LspRequestFn;
  /** SE-17 Delete-index action (app-data cache); shown only when BM25 advertised. */
  onDeleteIndex?(): void | Promise<void>;
}

const RENDER_PAGE = 100;

export function ProjectSearchPanel(props: ProjectSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [includeText, setIncludeText] = useState('');
  const [mode, setMode] = useState<SearchModeId>('literal');
  const [lspLine, setLspLine] = useState<string | null>(null);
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
  // F22: capabilities derive from the latest payload advertisement;
  // pre-search defaults are literal + regex (RP-U20), rest absent.
  const advertised = visiblePayload?.capabilities ?? payload?.capabilities;
  const caps = useMemo(() => deriveModeCapabilities(advertised), [advertised]);
  const modeCap = capabilityOf(caps, mode);
  const queryError = query === '' ? null : validateModeQuery(mode, query);
  const lspAvail = lspAvailability(advertised, props.lsp);
  const groups = useMemo(
    () => (visiblePayload !== null ? groupMatchesByFile(visiblePayload.matches) : []),
    [visiblePayload],
  );
  const page = useMemo(() => limitGroupedHits(groups, visibleLimit), [groups, visibleLimit]);
  const footers = useMemo(
    () => (visiblePayload !== null ? deriveFooters(visiblePayload) : null),
    [visiblePayload],
  );
  const canSubmit = root !== '' && query.trim() !== '' && queryError === null
    && include.error === null && modeCap.state === 'available';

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
            {visibleModes(caps).map((cap) => (
              <button key={cap.id} type="button"
                className={`cm-search-btn${cap.id === mode ? ' cm-search-btn--active' : ''}`}
                aria-pressed={cap.id === mode}
                disabled={cap.state !== 'available'}
                title={cap.reason ?? cap.label}
                onClick={() => { setMode(cap.id); setLspLine(null); }}>
                {cap.label}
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

      <p className="cm-search-semantics">{semanticsLineForMode(mode, caps)}</p>
      {mode === 'bm25' ? (
        <p className="cm-search-note">
          Index stays on this device (app-data cache, never synced). Candidates are leads — verify by exact search.{' '}
          <button type="button" className="cm-search-btn" disabled={props.onDeleteIndex === undefined}
            title={props.onDeleteIndex === undefined ? 'Delete-index is wired by the workspace (index seam).' : 'Delete the local search index; later queries run unranked scan-on-query.'}
            onClick={() => { void props.onDeleteIndex?.(); }}>
            Delete index
          </button>
        </p>
      ) : null}
      {lspLine !== null ? <p className="cm-search-note" role="status">{lspLine}</p> : null}
      <p className="cm-search-scope" title={root}>
        Scope: {root !== '' ? root : 'no project open'} · {scopeLabel(taskBound)}
        {taskBound ? '' : ' (no task bound)'}
      </p>
      {modeCap.state !== 'available' && modeCap.reason !== undefined ? (
        <p className="cm-search-note">{modeCap.reason}</p>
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
                <span key={`${match.path}:${match.line}:${match.column}:${hitIndex}`} className="cm-search-hitrow">
                  <button type="button" className="cm-search-hit"
                    disabled={props.onOpenResult === undefined}
                    title={props.onOpenResult === undefined
                      ? 'Open is wired by the workspace (editor seam).'
                      : `Open ${match.path}:${match.line}`}
                    onClick={() => props.onOpenResult?.(match)}>
                    <span className="cm-search-loc">{match.line}:{match.column}</span>
                    <span className="cm-search-excerpt">{match.excerpt}</span>
                    {match.proposed ? <span className="cm-search-badge">[proposed]</span> : null}
                  </button>
                  {LSP_OPS.slice(0, 3).map((op) => (
                    <button key={op} type="button" className="cm-search-btn"
                      disabled={lspAvail !== 'available'}
                      title={lspAvail === 'available'
                        ? `${LSP_OP_LABELS[op]} at ${match.path}:${match.line}:${match.column}`
                        : LSP_UNAVAILABLE_REASON}
                      onClick={() => {
                        void requestLspNavigation(
                          { op, root, path: match.path, line: match.line, column: match.column },
                          { advertised, request: props.lsp },
                        ).then((r) => setLspLine(lspResultLine(r)));
                      }}>
                      {LSP_OP_LABELS[op]}
                    </button>
                  ))}
                </span>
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
