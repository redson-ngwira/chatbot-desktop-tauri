// Marketplace catalogue derived from the real project context
// (`code_project_context` via bridge/ports/context.ts): discovered
// skills and MCP server names are local entries. There is no host
// install path, so no fake install actions are offered.
import type { CustomizeItem } from '../customizeData.ts';

export interface MarketplacePlugin {
  id: string;
  name: string;
  description: string;
  publisher: string;
  /** Tile background + letter used in place of a brand logo. */
  hue: string;
  verified?: boolean;
  /** Real host path when the DTO provides one (skill location). */
  path?: string;
  /** True when this plugin is already installed locally. */
  installed?: boolean;
  /** Marketplace folder path to install this entry from, when offered. */
  installMarketplacePath?: string;
  /** Marketplace entry name (install key) when offered. */
  installName?: string;
  detail?: {
    description: string;
    mcps: string[];
    skills: Pick<CustomizeItem, 'name' | 'description'>[];
    skillsTotal: number;
  };
}

export interface MarketplaceSection {
  id: string;
  title: string;
  /** Computed from the fetched arrays — never a fixture total. */
  total: number;
  plugins: MarketplacePlugin[];
}

const LOCAL_HUES = ['#2f6fed', '#0e9f6e', '#7c3aed', '#d97706', '#2563eb', '#059669'] as const;

export function hueFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return LOCAL_HUES[hash % LOCAL_HUES.length];
}

function skillPlugin(skill: {
  name: string;
  description: string;
  path: string;
}): MarketplacePlugin {
  return {
    id: `skill:${skill.name}`,
    name: skill.name,
    description: skill.description,
    publisher: 'Local',
    hue: hueFor(skill.name),
    path: skill.path,
    detail: {
      description: skill.description,
      mcps: [],
      skills: [],
      skillsTotal: 0,
    },
  };
}

function mcpPlugin(server: { name: string }): MarketplacePlugin {
  return {
    id: `mcp:${server.name}`,
    name: server.name,
    description: 'Configured in .cursor/mcp.json',
    publisher: 'Local',
    hue: hueFor(server.name),
    detail: {
      description: 'Configured in .cursor/mcp.json',
      mcps: [server.name],
      skills: [],
      skillsTotal: 0,
    },
  };
}

/** Local catalogue sections from the fetched project context. */
export function marketplaceSectionsFromContext(context: {
  skills: readonly { name: string; description: string; path: string }[];
  mcpServers: readonly { name: string }[];
}): MarketplaceSection[] {
  return [
    {
      id: 'skills',
      title: 'Skills',
      total: context.skills.length,
      plugins: context.skills.map(skillPlugin),
    },
    {
      id: 'mcps',
      title: 'MCP Servers',
      total: context.mcpServers.length,
      plugins: context.mcpServers.map(mcpPlugin),
    },
  ];
}

/** One marketplace entry as a catalogue row (installable when offered). */
export function marketplaceEntryPlugin(
  marketplace: { name: string; path: string },
  entry: { name: string; description: string; version: string },
  installedNames: ReadonlySet<string>,
): MarketplacePlugin {
  return {
    id: `marketplace:${marketplace.name}:${entry.name}`,
    name: entry.name,
    description: entry.description || `${entry.name} from ${marketplace.name}${entry.version ? ` · v${entry.version}` : ''}`,
    publisher: marketplace.name,
    hue: hueFor(entry.name),
    installed: installedNames.has(entry.name),
    installMarketplacePath: marketplace.path,
    installName: entry.name,
    detail: {
      description: entry.description,
      mcps: [],
      skills: [],
      skillsTotal: 0,
    },
  };
}

/** One installed plugin as a catalogue row (Personal tab). */
export function installedPluginRow(plugin: {
  name: string; displayName: string | null; description: string; publisher: string;
  version: string; path: string;
  components: { skills: string[]; agents: string[]; commands: string[]; rules: string[]; hooks: boolean; mcp: boolean };
}): MarketplacePlugin {
  return {
    id: `plugin:${plugin.path}`,
    name: plugin.displayName ?? plugin.name,
    description: plugin.description,
    publisher: plugin.publisher || 'Local',
    hue: hueFor(plugin.name),
    path: plugin.path,
    installed: true,
    detail: {
      description: plugin.description,
      mcps: plugin.components.mcp ? [plugin.name] : [],
      skills: plugin.components.skills.map((name) => ({ name, description: '' })),
      skillsTotal: plugin.components.skills.length,
    },
  };
}

/** Marketplace sections (one per imported marketplace) from host DTOs. */
export function marketplaceSectionsFromMarkets(
  markets: readonly {
    name: string; path: string;
    plugins: readonly { name: string; description: string; version: string }[];
  }[],
  installedNames: ReadonlySet<string>,
): MarketplaceSection[] {
  return markets.map((market) => ({
    id: `marketplace:${market.name}`,
    title: market.name,
    total: market.plugins.length,
    plugins: market.plugins.map((entry) => marketplaceEntryPlugin(market, entry, installedNames)),
  }));
}

/** Case-insensitive name/description/path filter for one section's rows. */
export function filterPlugins(
  plugins: MarketplacePlugin[],
  query: string,
): MarketplacePlugin[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return plugins;
  return plugins.filter(
    (plugin) =>
      plugin.name.toLowerCase().includes(needle)
      || plugin.description.toLowerCase().includes(needle)
      || (plugin.path ?? '').toLowerCase().includes(needle),
  );
}

/** Rows to render before expanding a section (screenshot shows four). */
export const MARKETPLACE_PAGE_SIZE = 4;

export function visiblePlugins(
  section: MarketplaceSection,
  query: string,
  expanded: boolean,
): MarketplacePlugin[] {
  const filtered = filterPlugins(section.plugins, query);
  if (query.trim() !== '' || expanded) return filtered;
  return filtered.slice(0, MARKETPLACE_PAGE_SIZE);
}

/** Hidden tail count behind a section's "Show N more" footer. */
export function remainingCount(
  section: MarketplaceSection,
  query: string,
  expanded: boolean,
): number {
  if (query.trim() !== '' || expanded) return 0;
  return Math.max(0, section.plugins.length - MARKETPLACE_PAGE_SIZE);
}
