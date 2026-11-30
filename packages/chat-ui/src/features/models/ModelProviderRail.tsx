import { useState } from 'react';
import { ChevronDown, Clock3, Search, Star } from 'lucide-react';
import type { useModelBrowser, ModelScope } from './useModelBrowser';
const scopes: [ModelScope, string][] = [
  ['all', 'All models'],
  ['favorites', 'Favorites'],
  ['recent', 'Recent'],
];
export default function ModelProviderRail({
  browser,
}: {
  browser: ReturnType<typeof useModelBrowser>;
}) {
  const [expanded, setExpanded] = useState(false);
  const label =
    browser.providers.find((entry) => entry.id === browser.provider)?.label || 'All providers';
  return (
    <aside
      className="model-browser-providers"
      data-expanded={expanded}
      aria-label="Filter model providers"
    >
      <nav aria-label="Model collections">
        {scopes.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={browser.scope === id}
            onClick={() => {
              browser.setScope(id);
              browser.setProvider('');
            }}
          >
            {id === 'favorites' ? (
              <Star size={16} />
            ) : id === 'recent' ? (
              <Clock3 size={16} />
            ) : (
              <span className="model-collection-dot" />
            )}
            {label}
          </button>
        ))}
      </nav>
      <button
        className="model-mobile-provider"
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {label}
        <ChevronDown size={16} />
      </button>
      <div className="model-provider-controls">
        <label className="model-provider-search">
          <Search size={16} />
          <input
            aria-label="Find a provider"
            placeholder="Find a provider"
            value={browser.providerQuery}
            onChange={(e) => browser.setProviderQuery(e.target.value)}
          />
        </label>
        <div className="model-provider-list">
          <button
            type="button"
            aria-pressed={!browser.provider}
            onClick={() => {
              browser.setProvider('');
              setExpanded(false);
            }}
          >
            All providers<span>{browser.providers.length}</span>
          </button>
          {browser.matchingProviders.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={browser.provider === item.id}
              onClick={() => {
                browser.setProvider(item.id);
                setExpanded(false);
              }}
            >
              <span>{item.label}</span>
              <small>{item.count}</small>
            </button>
          ))}
          {browser.moreProviders && (
            <button type="button" className="text-link" onClick={browser.showMoreProviders}>
              More providers
            </button>
          )}
          {!browser.matchingProviders.length && (
            <p className="model-picker-empty">No matching providers.</p>
          )}
        </div>
      </div>
    </aside>
  );
}
