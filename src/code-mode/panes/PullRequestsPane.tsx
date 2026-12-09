import { useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import {
  PR_CONTEXT_NO_MATCH, PR_LIST_HOST_NOTE, filterPrRows, prContextRows, prDisabledText,
  usePullRequestHost,
} from './prHost.ts';
import './panes.css';
import './browser.css';

/**
 * Pull Requests pane (Cursor screenshot 01_18_01 empty state, docs:
 * "See all of an agent's pull requests in one tab" opened from the new-tab
 * menu).
 *
 * In Tauri the pane loads the real PR context for this checkout
 * (branch / head / upstream / remote via `code_pull_request_context`,
 * prHost.ts) and offers the opener (`code_open_pull_request` returns
 * only the URL; the host never spawns a browser, so the pane opens
 * it with `window.open`). The host has no PR-list command, so the
 * pane always states that limitation instead of inventing rows or
 * claiming an empty agent PR list; the search box only filters the
 * context rows. Outside Tauri no context is loaded and the same
 * honest note is shown.
 */
export function PullRequestsPane() {
  const [query, setQuery] = useState('');
  const { live, loading, error, context, opening, openError, openPr } = usePullRequestHost();
  const rows = context ? filterPrRows(prContextRows(context), query) : [];
  const disabledText = context ? prDisabledText(context) : null;

  return (
    <div className="rp brw-root" aria-label="Pull requests">
      <div className="brw-pr-head">
        <label className="brw-pr-search">
          <Search aria-hidden />
          <input
            className="brw-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={live ? 'Search pull request context…' : 'Search by title, number, branch, or thread'}
            aria-label={live ? 'Search pull request context' : 'Search by title, number, branch, or thread'}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>
      {live ? (
        loading ? (
          <p className="brw-pr-empty">Loading pull request context…</p>
        ) : error ? (
          <p className="brw-pr-empty" role="alert">{error}</p>
        ) : context ? (
          <div className="rp-props" aria-label="Pull request context">
            <div className="rp-props-title">Pull request context</div>
            {rows.map((row) => (
              <div className="rp-prop-row" key={row.label}>
                <span className="rp-prop-key">{row.label}</span>
                <span>{row.value}</span>
              </div>
            ))}
            {query.trim() && rows.length === 0 ? (
              <p className="brw-pr-empty">{PR_CONTEXT_NO_MATCH}</p>
            ) : null}
            <button
              type="button"
              className="rp-btn rp-btn-primary"
              style={{ marginTop: 10 }}
              disabled={!context.canOpen || opening}
              title={disabledText ?? 'Open a pull request on GitHub'}
              onClick={openPr}
            >
              <ExternalLink aria-hidden /> {opening ? 'Opening…' : 'Open pull request'}
            </button>
            {disabledText ? <p className="brw-pr-empty">{disabledText}</p> : null}
            {openError ? <p className="brw-pr-empty" role="alert">{openError}</p> : null}
            <p className="brw-pr-empty">{PR_LIST_HOST_NOTE}</p>
          </div>
        ) : null
      ) : (
        <p className="brw-pr-empty">
          {query.trim() ? PR_CONTEXT_NO_MATCH : PR_LIST_HOST_NOTE}
        </p>
      )}
    </div>
  );
}
