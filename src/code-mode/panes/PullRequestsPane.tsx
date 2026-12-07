import { useState } from 'react';
import { Search } from 'lucide-react';
import './panes.css';
import './browser.css';

/**
 * Pull Requests pane (Cursor screenshot 01_18_01 empty state, docs:
 * "See all of an agent's pull requests in one tab" opened from the new-tab
 * menu). Empty fixture only: no agent PRs are loaded in this preview, so
 * the body is the capture's centred empty line, swapped for a search
 * variant while the query is non-empty.
 */
export function PullRequestsPane() {
  const [query, setQuery] = useState('');

  return (
    <div className="rp brw-root" aria-label="Pull requests">
      <div className="brw-pr-head">
        <label className="brw-pr-search">
          <Search aria-hidden />
          <input
            className="brw-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, number, branch, or thread"
            aria-label="Search by title, number, branch, or thread"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>
      <p className="brw-pr-empty">
        {query.trim()
          ? 'No pull requests match your search.'
          : 'No pull requests by this agent yet.'}
      </p>
    </div>
  );
}
