import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import PluginIcon from './PluginIcon';
import PluginDirectoryRows from './PluginDirectoryRows';
import type { PluginsState } from './state';
import type { PluginManifest } from './types';
import './browse.css';

const PAGE_SIZE = 36;

export default function PluginDirectory({
  state,
  view,
  onOpen,
  onView,
  query,
  onQuery,
  onConnect,
  busy,
}: {
  state: PluginsState;
  view: 'discover' | 'installed';
  onOpen: (manifest: PluginManifest) => void;
  onView: (view: 'discover' | 'installed') => void;
  query: string;
  onQuery: (query: string) => void;
  onConnect: (manifest: PluginManifest) => void;
  busy: boolean;
}) {
  const [filter, setFilter] = useState({ category: '', limit: PAGE_SIZE });
  const more = useRef<HTMLDivElement>(null);
  const publicView = view === 'discover';
  const collection = publicView
    ? state.catalog.filter((item) => item.connector?.toolkit)
    : state.installed.map(({ manifest }) => manifest);
  const categories = Array.from(
    new Set(collection.map(({ category }) => category).filter(Boolean)),
  ).sort();
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const entries = collection.filter(
    (entry) =>
      (!filter.category || entry.category === filter.category) &&
      terms.every((term) =>
        `${entry.name} ${entry.description} ${entry.category}`.toLocaleLowerCase().includes(term),
      ),
  );
  const browse = publicView && !terms.length && !filter.category;
  const popular = browse && state.catalogProvider === 'composio' ? entries.slice(0, 8) : [];
  const rest = entries.slice(popular.length, filter.limit);
  const hasMore = entries.length > filter.limit;
  useEffect(() => {
    const marker = more.current;
    if (!hasMore || !marker) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setFilter((current) => ({ ...current, limit: current.limit + PAGE_SIZE }));
    }, { rootMargin: '240px' });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [hasMore, filter.limit, query, view]);
  function selectView(next: typeof view) {
    setFilter({ category: '', limit: PAGE_SIZE });
    onView(next);
  }

  return (
    <div className="app-directory">
      <header className="app-directory-heading">
        <h1>Apps</h1>
        <label className="app-directory-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            placeholder="Search apps"
            aria-label="Search apps"
            value={query}
            onChange={(e) => {
              setFilter((current) => ({ ...current, limit: PAGE_SIZE }));
              onQuery(e.target.value);
            }}
            maxLength={200}
          />
          {query && (
            <button type="button" aria-label="Clear app search" onClick={() => {
              setFilter((current) => ({ ...current, limit: PAGE_SIZE }));
              onQuery('');
            }}>
              <X size={15} />
            </button>
          )}
        </label>
      </header>
      {browse && state.installed.some((plugin) => plugin.connection?.status === 'connected') && (
        <section className="app-directory-installed">
          <button
            className="app-directory-section-link"
            type="button"
            onClick={() => selectView('installed')}
          >
            Connected <ChevronRight size={16} />
          </button>
          <div className="app-directory-rail">
            {state.installed
              .filter((plugin) => plugin.connection?.status === 'connected')
              .slice(0, 12)
              .map((plugin) => (
                <button
                  type="button"
                  key={plugin.id}
                  aria-label={plugin.manifest.name}
                  title={plugin.manifest.name}
                  onClick={() => onOpen(plugin.manifest)}
                >
                  <PluginIcon manifest={plugin.manifest} />
                </button>
              ))}
          </div>
        </section>
      )}
      <div className="app-directory-filter-bar">
        <nav className="app-directory-collections" aria-label="App collection">
          <button type="button" aria-pressed={publicView} onClick={() => selectView('discover')}>
            Browse
          </button>
          <button type="button" aria-pressed={!publicView} onClick={() => selectView('installed')}>
            Your apps
          </button>
        </nav>
        {categories.length > 1 && (
          <select
            className="app-directory-category"
            aria-label="Filter by category"
            value={filter.category}
            onChange={(e) => setFilter({ category: e.target.value, limit: PAGE_SIZE })}
          >
            <option value="">All categories</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
      </div>
      {publicView && state.catalogError && (
        <p className="app-directory-result-count" role="status">
          {state.catalogError}{' '}
          <button
            type="button"
            className="app-directory-section-link"
            disabled={state.loading}
            onClick={state.reload}
          >
            Refresh
          </button>
        </p>
      )}
      {state.loading && !collection.length && <p role="status">Loading apps…</p>}
      {!!popular.length && (
        <PluginDirectoryRows
          title="Popular"
          entries={popular}
          state={state}
          onOpen={onOpen}
          onConnect={onConnect}
          busy={busy}
        />
      )}
      {!!rest.length && (
        <PluginDirectoryRows
          title={
            terms.length
              ? 'Search results'
              : filter.category || (publicView ? 'Browse apps' : 'Your apps')
          }
          entries={rest}
          state={state}
          onOpen={onOpen}
          onConnect={onConnect}
          busy={busy}
        />
      )}
      {!entries.length && !state.loading && !(publicView && state.catalogError) && (
        <p className="app-directory-result-count" role="status">
          {query || filter.category
            ? 'No matching apps.'
            : publicView
              ? 'No apps are available.'
              : 'No connected apps yet.'}
        </p>
      )}
      {hasMore && <div ref={more} style={{ height: 1 }} aria-hidden="true" />}
    </div>
  );
}
