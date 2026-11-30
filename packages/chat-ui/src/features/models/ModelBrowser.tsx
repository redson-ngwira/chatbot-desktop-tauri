import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import type { ModelInfo } from '../../shared/types';
import { useModelBrowser, type Capability } from './useModelBrowser';
import ModelProviderRail from './ModelProviderRail';
import ModelOption from './ModelOption';
const filters: [Capability, string][] = [
  ['all', 'Any capability'],
  ['vision', 'Images'],
  ['pdf', 'PDFs'],
  ['tools', 'Tools'],
  ['webSearch', 'Web search'],
];
export default function ModelBrowser({
  models,
  model,
  userID,
  disabled,
  onChange,
  onClose,
  onRefresh,
}: {
  models: ModelInfo[];
  model: string;
  userID?: string;
  disabled: boolean;
  onChange: (id: string) => void;
  onClose: () => void;
  onRefresh?: () => Promise<void>;
}) {
  const browser = useModelBrowser(models, userID);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const flight = useRef(false);
  const results = useRef<HTMLDivElement>(null);
  useEffect(() => {
    results.current?.scrollTo({ top: 0 });
  }, [
    browser.page,
    browser.query,
    browser.provider,
    browser.scope,
    browser.capability,
    browser.availableOnly,
  ]);
  const refresh = useCallback(async () => {
    if (!onRefresh || flight.current) return;
    flight.current = true;
    setRefreshing(true);
    try {
      await onRefresh();
      setRefreshError(false);
    } catch {
      setRefreshError(true);
    } finally {
      flight.current = false;
      setRefreshing(false);
    }
  }, [onRefresh]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return (
    <Modal
      title="Choose your model"
      onClose={onClose}
      className="model-browser-dialog"
      backdropClassName="model-browser-backdrop"
    >
      <p className="model-browser-intro">
        Choose how you think things through. Your choice carries into new chats.
      </p>
      <div className="model-browser-layout">
        <ModelProviderRail browser={browser} />
        <section className="model-browser-main" aria-label="Models">
          <div className="model-browser-search">
            <Search size={18} aria-hidden="true" />
            <input
              data-autofocus={
                typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches
                  ? true
                  : undefined
              }
              placeholder="Find a model"
              aria-label="Search models"
              value={browser.query}
              onChange={(e) => browser.setQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            {browser.query && (
              <button
                type="button"
                className="icon-button"
                aria-label="Clear model search"
                onClick={() => browser.setQuery('')}
              >
                <X size={15} />
              </button>
            )}
          </div>
          <div className="model-browser-filters">
            <label>
              <span className="sr-only">Capability</span>
              <select
                value={browser.capability}
                onChange={(e) => browser.setCapability(e.target.value as Capability)}
              >
                {filters.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={browser.availableOnly}
                onChange={(e) => browser.setAvailableOnly(e.target.checked)}
              />
              Available only
            </label>
          </div>
          <div className="model-browser-results" ref={results}>
            {!!model && !models.some((entry) => entry.id === model && entry.configured) && (
              <p className="model-picker-notice" role="status">
                This conversation’s model is unavailable. Choose another model to continue.
              </p>
            )}
            {refreshError && (
              <p className="model-picker-notice" role="status">
                Couldn’t refresh. Your previous model list is still available.
              </p>
            )}
            {browser.storageError && (
              <p className="model-picker-notice" role="alert">
                Browser storage is unavailable. Favorites will not be kept after closing this
                window.
              </p>
            )}
            <p className="model-browser-count" role="status">
              {browser.filtered.length} {browser.filtered.length === 1 ? 'model' : 'models'}
              {browser.provider &&
                ` from ${browser.providers.find((p) => p.id === browser.provider)?.label || browser.provider}`}
            </p>
            <ul className="model-browser-options">
              {browser.visible.map((entry) => (
                <ModelOption
                  key={entry.id}
                  model={entry}
                  disabled={disabled}
                  selected={model === entry.id}
                  favorite={browser.preferences.favorites.includes(entry.id)}
                  onFavorite={() => browser.toggleFavorite(entry.id)}
                  onSelect={() => {
                    onChange(entry.id);
                    onClose();
                  }}
                />
              ))}
            </ul>
            {!browser.filtered.length && (
              <div className="model-browser-empty">
                <h3>
                  {browser.scope === 'favorites'
                    ? 'Keep your best models close.'
                    : browser.scope === 'recent'
                      ? 'Your recent choices will appear here.'
                      : 'No models match these filters.'}
                </h3>
                <p>
                  {browser.scope === 'favorites'
                    ? 'Use the star beside a model to save it in this browser.'
                    : 'Try another search or clear the filters.'}
                </p>
                <button type="button" className="secondary-button small" onClick={browser.reset}>
                  Browse all models
                </button>
              </div>
            )}
          </div>
          <footer className="model-browser-footer">
            <span>
              Page {browser.page + 1} of {browser.pages}
            </span>
            <div>
              <button
                type="button"
                className="icon-button"
                aria-label="Previous model page"
                disabled={browser.page === 0}
                onClick={() => browser.setPage(browser.page - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Next model page"
                disabled={browser.page + 1 >= browser.pages}
                onClick={() => browser.setPage(browser.page + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </footer>
        </section>
      </div>
      <footer className="model-browser-bottom">
        <span>Favorites and recent choices stay in this browser.</span>
        {onRefresh && (
          <button type="button" disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh catalogue'}
          </button>
        )}
      </footer>
    </Modal>
  );
}
