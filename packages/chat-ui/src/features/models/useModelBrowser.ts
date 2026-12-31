import { useEffect, useMemo, useState } from 'react';
import type { ModelInfo } from '../../shared/types';
import { readModelPreferences, writeModelPreferences } from '../../shared/lib/modelPreferences';
import { modelGroups } from './catalog';
export type ModelScope = 'all' | 'favorites' | 'recent';
export type Capability = 'vision' | 'pdf' | 'tools' | 'webSearch' | 'audio' | 'video';
const PAGE_SIZE = 30;
export function useModelBrowser(models: ModelInfo[], userID?: string) {
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('');
  const [providerQuery, setProviderQuery] = useState('');
  const [providerLimit, setProviderLimit] = useState(20);
  const [scope, setScope] = useState<ModelScope>('all');
  const [capability, setCapability] = useState<Capability[]>([]);
  const [availableOnly, setAvailableOnly] = useState(true);
  const [page, setPage] = useState(0);
  const [preferences, setPreferences] = useState(() => readModelPreferences(userID));
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const sync = () => setPreferences(readModelPreferences(userID));
    sync();
    window.addEventListener('redchats:models', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('redchats:models', sync);
      window.removeEventListener('storage', sync);
    };
  }, [userID]);
  useEffect(() => setPage(0), [query, provider, scope, capability, availableOnly]);
  useEffect(() => setProviderLimit(20), [providerQuery]);
  const providers = useMemo(
    () =>
      modelGroups(availableOnly ? models.filter(entry => entry.configured) : models, '')
        .map(([id, group]) => ({ id, label: group.label, count: group.models.length }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [models, availableOnly],
  );
  const matchingProviders = providers.filter((item) =>
    `${item.label} ${item.id}`
      .toLocaleLowerCase()
      .includes(providerQuery.toLocaleLowerCase().trim()),
  );
  const filtered = useMemo(() => {
    const found = modelGroups(models, query)
      .flatMap(([, group]) => group.models)
      .filter(
        (entry) =>
          (!provider || entry.provider === provider) &&
          (!availableOnly || entry.configured) &&
          capability.every(key => entry[key]) &&
          (scope === 'all' ||
            preferences[scope === 'favorites' ? 'favorites' : 'recent'].includes(entry.id)),
      );
    return found.sort((a, b) =>
      scope === 'recent'
        ? preferences.recent.indexOf(a.id) - preferences.recent.indexOf(b.id)
        : Number(b.configured) - Number(a.configured) ||
          Number(preferences.favorites.includes(b.id)) - Number(preferences.favorites.includes(a.id)) ||
          a.label.localeCompare(b.label),
    );
  }, [models, query, provider, availableOnly, capability, scope, preferences]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  function toggleFavorite(id: string) {
    const current = readModelPreferences(userID);
    const favorites = current.favorites.includes(id)
      ? current.favorites.filter((item) => item !== id)
      : [id, ...current.favorites].slice(0, 100);
    const next = { ...current, favorites };
    setPreferences(next);
    setStorageError(!writeModelPreferences(userID, next));
  }
  function reset() {
    setQuery('');
    setProvider('');
    setCapability([]);
    setProviderQuery('');
    setPage(0);
    setScope('all');
    setAvailableOnly(true);
  }
  return {
    query,
    setQuery,
    provider,
    setProvider,
    providerQuery,
    setProviderQuery,
    scope,
    setScope,
    capability,
    setCapability,
    availableOnly,
    setAvailableOnly,
    preferences,
    toggleFavorite,
    storageError,
    providers,
    matchingProviders: matchingProviders.slice(0, providerLimit),
    moreProviders: matchingProviders.length > providerLimit,
    showMoreProviders: () => setProviderLimit((value) => value + 20),
    filtered,
    visible: filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE),
    page: currentPage,
    pages,
    setPage,
    reset,
  };
}
