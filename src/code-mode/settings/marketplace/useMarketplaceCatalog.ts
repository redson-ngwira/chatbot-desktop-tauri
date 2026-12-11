// Loads installed plugins + imported marketplaces from the host and
// performs marketplace installs (shared by MarketplacePage flows).
import { useCallback, useEffect, useState } from 'react';
import {
  agentMarketplaceList, agentPluginInstallFromMarketplace, agentPluginList,
  type MarketplaceInfo, type PluginInfo,
} from '../../bridge/ports/plugins.ts';
import { SKILL_CATALOG_CHANGED } from '../useProjectContext.ts';
import type { MarketplacePlugin } from './marketplaceData.ts';

export interface MarketplaceCatalog {
  plugins: PluginInfo[] | null;
  markets: MarketplaceInfo[] | null;
  error: string;
  installing: string | null;
  reload(): Promise<void>;
  install(plugin: MarketplacePlugin): Promise<void>;
}

export function useMarketplaceCatalog(root: string | null): MarketplaceCatalog {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  const [markets, setMarkets] = useState<MarketplaceInfo[] | null>(null);
  const [error, setError] = useState('');
  const [installing, setInstalling] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!root) { setPlugins([]); setMarkets([]); return; }
    try {
      const [list, available] = await Promise.all([agentPluginList(root), agentMarketplaceList(root)]);
      setPlugins(list); setMarkets(available); setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [root]);

  useEffect(() => { void reload(); }, [reload]);

  const install = useCallback(async (plugin: MarketplacePlugin) => {
    if (!root || !plugin.installMarketplacePath || !plugin.installName || installing) return;
    setInstalling(plugin.installName);
    setError('');
    try {
      await agentPluginInstallFromMarketplace(root, 'user', plugin.installMarketplacePath, plugin.installName);
      await reload();
      window.dispatchEvent(new Event(SKILL_CATALOG_CHANGED));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setInstalling(null);
    }
  }, [root, installing, reload]);

  return { plugins, markets, error, installing, reload, install };
}
