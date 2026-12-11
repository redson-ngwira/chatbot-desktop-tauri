import { useState } from 'react';
import { ExternalLink, GitPullRequest, RefreshCw, Search } from 'lucide-react';
import type { PullRequestRow } from '../bridge/shapes/versioning.ts';
import { prDisabledText } from './prHost.ts';
import { usePullRequestList } from './usePullRequestList.ts';
import { PullRequestDraft } from './PullRequestDraft.tsx';
import { PullRequestDetails } from './PullRequestDetails.tsx';
import './panes.css';
import './browser.css';
import './browserExtra.css';

function status(row: PullRequestRow): string {
  if (row.state === 'OPEN') return row.isDraft ? 'Draft' : 'Open';
  if (row.state === 'MERGED') return 'Merged';
  if (row.state === 'CLOSED') return 'Closed';
  return row.state;
}

export function PullRequestsPane() {
  const [query, setQuery] = useState('');
  const [baseDraft, setBaseDraft] = useState<{ key: string; value: string }>();
  const [draftScope, setDraftScope] = useState<string>();
  const [selection, setSelection] = useState<{ scope: string; number: number; notice?: string }>();
  const { live, pulls, context, root, opening, openError, browse, refresh } = usePullRequestList();
  const branchKey = `${root ?? ''}\n${context?.branch ?? ''}`;
  const base = baseDraft?.key === branchKey ? baseDraft.value : '';
  const remote = context?.remote;
  const repository = remote ? `${remote.host}/${remote.owner}/${remote.repo}` : '';
  const repositoryScope = `${root ?? ''}\n${repository}`;
  const draftKey = `${repositoryScope}\n${context?.headSha ?? ''}`;
  const selected = selection?.scope === repositoryScope ? selection : undefined;
  const canCreate = Boolean(root && context?.canOpen && context.branch && context.headSha);
  const needle = query.trim().toLowerCase();
  const rows = pulls.state === 'ready' ? pulls.rows : [];
  const filtered = rows.filter((row) =>
    [String(row.number), `#${row.number}`, row.title, row.headRefName, row.baseRefName, status(row)]
      .some((value) => value.toLowerCase().includes(needle)));

  if (!live) return <div className="rp brw-root"><p className="brw-pr-empty">Open a GitHub workspace in Redchats Desktop to view pull requests.</p></div>;

  return (
    <section className="rp brw-root" aria-label="Pull requests">
      <header className="brw-pr-toolbar">
        <label className="brw-pr-search">
          <Search aria-hidden />
          <input className="brw-search-input" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pull requests…" aria-label="Search pull requests" />
        </label>
        <button type="button" className="rp-icon-btn" aria-label="Refresh pull requests"
          disabled={pulls.state === 'loading'} onClick={refresh}>
          <RefreshCw size={14} aria-hidden />
        </button>
      </header>
      <div className="brw-pr-scroll">
        {context?.remote ? (
          <form className="brw-pr-compare" onSubmit={(event) => {
            event.preventDefault();
            void browse({ baseBranch: base.trim() || undefined });
          }}>
            <strong>{context.remote.owner}/{context.remote.repo}</strong>
            {context.branch ? <span>Current branch · {context.branch}</span> : null}
            {context.canOpen ? (
              <div className="brw-pr-compare-controls">
                <label>
                  Base branch
                  <input value={base} onChange={(event) => setBaseDraft({ key: branchKey, value: event.target.value })}
                    placeholder={context.baseBranch && context.baseBranch !== context.branch
                      ? context.baseBranch : 'Choose on GitHub'} maxLength={1024} />
                </label>
                <button type="submit" className="rp-btn rp-btn-primary" disabled={Boolean(opening)}>
                  <ExternalLink size={14} aria-hidden />
                  {opening === 'compare' ? 'Opening…' : 'Compare on GitHub'}
                </button>
              </div>
            ) : <p>{prDisabledText(context)}</p>}
          </form>
        ) : null}
        {root && context?.branch && context.headSha && canCreate && draftScope === draftKey ? (
          <PullRequestDraft key={draftKey} root={root} branch={{
            repository, branch: context.branch, headSha: context.headSha,
            baseBranch: base.trim() || (context.baseBranch !== context.branch ? context.baseBranch ?? '' : ''),
          }} onCancel={() => setDraftScope(undefined)} onCreated={(result) => {
            setDraftScope(undefined);
            setSelection({ scope: repositoryScope, number: result.number, notice: result.alreadyOpen
              ? `Opened existing pull request #${result.number}.` : `Created pull request #${result.number}.` });
            refresh();
          }} />
        ) : canCreate ? (
          <div className="brw-pr-create">
            <button type="button" className="rp-btn" onClick={() => setDraftScope(draftKey)}>
              <GitPullRequest size={14} /> New pull request
            </button>
          </div>
        ) : null}
        {root && selected ? <>
          {selected.notice ? <p className="brw-pr-empty" role="status">{selected.notice}</p> : null}
          <PullRequestDetails key={`${repositoryScope}\n${selected.number}`} root={root}
            repository={repository} number={selected.number} onBrowse={() => void browse({ prNumber: selected.number })}
            onClose={() => setSelection(undefined)} />
        </> : null}
        {openError ? <p className="brw-pr-empty" role="alert">{openError}</p> : null}
        {pulls.state === 'loading' ? <p className="brw-pr-empty" role="status">Loading pull requests…</p> : null}
        {pulls.state === 'error' ? <p className="brw-pr-empty" role="alert">{pulls.message}</p> : null}
        {pulls.state === 'ready' && filtered.length === 0 ? (
          <p className="brw-pr-empty">{rows.length ? 'No pull requests match your search.' : 'No pull requests in this repository yet.'}</p>
        ) : null}
        {pulls.state === 'ready' && filtered.length > 0 ? (
          <ul className="brw-pr-list">
            {filtered.map((row) => (
              <li key={row.number}>
                <button type="button" aria-pressed={selected?.number === row.number}
                  onClick={() => setSelection({ scope: repositoryScope, number: row.number })}>
                  <GitPullRequest size={15} aria-hidden />
                  <span className="brw-pr-details">
                    <strong>{row.title}</strong>
                    <span>#{row.number} · {status(row)} · {row.headRefName} → {row.baseRefName}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
