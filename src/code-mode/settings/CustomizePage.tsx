import { useEffect, useMemo, useRef, useState } from 'react';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import {
  Blocks, Check, ChevronDown, FileText, Filter, Globe, List, ListFilter,
  Package, Search, Zap,
} from 'lucide-react';
import { Button, Input } from '../ui/index.ts';
import {
  CUSTOMIZE_TABS, customizeEmptyText, sectionMatchesScope, sectionsFromContext,
  type CustomizeScope, type CustomizeTab,
} from './customizeData.ts';
import McpSections from './McpSections.tsx';
import PluginSections from './PluginSections.tsx';
import PropertiesRail from './PropertiesRail.tsx';
import ItemSectionBlock, { type SelectedItem } from './ItemSectionBlock.tsx';
import PromoBanner from './PromoBanner.tsx';
import PluginDetail from './PluginDetail.tsx';
import { SKILL_CATALOG_CHANGED, useProjectContext } from './useProjectContext.ts';
import { useStoredSetting } from './page/storedSetting.ts';
import './settings.css';

const TAB_ICON: Record<CustomizeTab, typeof List> = {
  Plugins: Package, MCPs: Blocks, Skills: Zap, Subagents: Filter,
  Rules: List, Commands: Zap, Hooks: FileText,
};

/**
 * Customize page fed by the real project context
 * (`agent_current_dir` + `code_project_context`): Skills from the
 * discovered skills catalogue, Rules from instruction sources, MCPs
 * from `.cursor/mcp.json` descriptors. Counts are computed from the
 * fetched arrays. Outside Tauri (browser preview) an honest
 * unavailable state shows instead of fixture data.
 */
export default function CustomizePage({
  initialTab = 'Rules',
  onOpenMarketplace,
  onDone,
}: {
  /** Tab shown on mount (host hints it, e.g. MCP panel Manage -> MCPs). */
  initialTab?: CustomizeTab;
  /** Opens the Marketplace browse page; without it the button stays disabled. */
  onOpenMarketplace?: () => void;
  /** Plugins tab "Done" action (returns to chat); hidden when absent. */
  onDone?: () => void;
} = {}) {
  // Tab/scope are user preferences persisted locally; search text,
  // menus and selections are transient and stay in React state.
  const [tab, setTab] = useStoredSetting<CustomizeTab>('customize.tab', initialTab);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useStoredSetting<CustomizeScope>('customize.scope', 'All');
  const [scopeOpen, setScopeOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [pluginItem, setPluginItem] = useState<{ name: string; description: string; path?: string } | null>(null);
  const contextState = useProjectContext();

  const context = contextState.status === 'ready' ? contextState.context : null;
  const isPluginsOrMcps = tab === 'Plugins' || tab === 'MCPs';

  // Scaffold the real `~/.redchats/` + `<root>/.redchats/` folders
  // once per workspace (idempotent host-side), then refresh the
  // listings so Customize shows folder contents, not fixtures.
  const scaffoldedFor = useRef<string | null>(null);
  const contextRoot = context?.root;
  useEffect(() => {
    if (!contextRoot || scaffoldedFor.current === contextRoot) return;
    scaffoldedFor.current = contextRoot;
    void tauriInvoke('agent_home_init', { root: contextRoot })
      .then(() => window.dispatchEvent(new Event(SKILL_CATALOG_CHANGED)))
      .catch(() => { /* read-only home: listings still reflect existing folders */ });
  }, [contextRoot]);

  const sections = useMemo(() => {
    if (!context) return [];
    return sectionsFromContext(tab, context).filter((s) => sectionMatchesScope(s, scope));
  }, [tab, scope, context]);

  function selectTab(next: CustomizeTab): void {
    setTab(next);
    setPluginItem(null);
    setSelected(null);
  }

  const TabIcon = TAB_ICON[tab];

  return (
    <div className="cm-customize">
      {scopeOpen ? (
        <button
          type="button" className="cm-customize-backdrop" aria-label="Close scope menu"
          onClick={() => setScopeOpen(false)}
        />
      ) : null}
      <div className="cm-customize-listcol">
        {pluginItem ? (
          <div className="cm-customize-inner">
            <PluginDetail
              name={pluginItem.name}
              detail={{
                description: pluginItem.description,
                publisher: 'Local',
                version: '—',
                path: pluginItem.path,
                commands: [],
              }}
              onBack={() => setPluginItem(null)}
            />
          </div>
        ) : (
          <div className="cm-customize-inner">
            <PromoBanner />
            <div className="cm-customize-head">
              <span className="cm-customize-search">
                <Search size={14} className="cm-customize-search-icon" aria-hidden="true" />
                <Input
                  value={query}
                  aria-label="Search Plugins, Skills, MCPs"
                  placeholder="Search Plugins, Skills, MCPs..."
                  onChange={(event) => setQuery(event.target.value)}
                />
              </span>
              <Button
                aria-disabled={onOpenMarketplace ? undefined : 'true'}
                title={onOpenMarketplace ? undefined : 'Marketplace is not available in this preview'}
                onClick={(event) => {
                  if (onOpenMarketplace) onOpenMarketplace();
                  else event.preventDefault();
                }}
              >
                Browse Marketplace
              </Button>
            </div>

            <div className="cm-customize-toolbar">
              <span className="cm-scope-wrap">
                <button
                  type="button"
                  className="cm-customize-tab cm-scope-btn"
                  aria-haspopup="menu"
                  aria-expanded={scopeOpen}
                  onClick={() => setScopeOpen((v) => !v)}
                >
                  <Globe size={13} aria-hidden="true" />
                  {scope}
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
                {scopeOpen ? (
                  <span className="cm-scope-menu" role="menu" aria-label="Scope">
                    {(['All', 'User', 'Plugins'] as CustomizeScope[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        role="menuitemradio"
                        aria-checked={s === scope}
                        className="cm-scope-item"
                        onClick={() => { setScope(s); setScopeOpen(false); }}
                      >
                        <span>{s}</span>
                        {s === scope ? <Check size={13} aria-hidden="true" /> : null}
                      </button>
                    ))}
                  </span>
                ) : null}
              </span>
              <span className="cm-customize-tabs" role="group" aria-label="Customize categories">
                {CUSTOMIZE_TABS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`cm-customize-tab${name === tab ? ' cm-customize-tab--active' : ''}`}
                    aria-pressed={name === tab}
                    onClick={() => selectTab(name)}
                  >
                    {name}
                  </button>
                ))}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="cm-customize-filter-btn"
                aria-label="Filter by scope"
                aria-expanded={scopeOpen}
                title="Filter by scope"
                onClick={() => setScopeOpen((v) => !v)}
              >
                <ListFilter size={15} />
              </Button>
            </div>

            {contextState.status === 'unavailable' ? (
              <p className="cm-customize-empty" role="status">
                Customize isn’t available outside the desktop app.
              </p>
            ) : contextState.status === 'loading' ? (
              <p className="cm-customize-empty" role="status">Loading project context…</p>
            ) : contextState.status === 'error' ? (
              <p className="cm-customize-empty" role="alert">
                Couldn’t load project context: {contextState.error}
              </p>
            ) : tab === 'MCPs' ? (
              <McpSections servers={context?.mcpServers ?? []} query={query} />
            ) : tab === 'Plugins' ? (
              <PluginSections
                root={context?.root ?? null}
                query={query}
                onBrowseMarketplace={onOpenMarketplace}
                onDone={onDone}
              />
            ) : sections.length === 0 ? (
              <p className="cm-customize-empty">{customizeEmptyText(tab)}</p>
            ) : (
              sections.map((section) => (
                <ItemSectionBlock
                  key={section.id}
                  section={section}
                  tab={tab}
                  query={query}
                  expanded={Boolean(expanded[section.id])}
                  selected={selected}
                  TabIcon={TabIcon}
                  onToggleExpand={() =>
                    setExpanded((prev) => ({ ...prev, [section.id]: !prev[section.id] }))}
                  onSelect={(item) => setSelected({ sectionId: section.id, item })}
                />
              ))
            )}
          </div>
        )}
      </div>

      {!isPluginsOrMcps && !pluginItem && selected ? (
        <PropertiesRail selected={selected} />
      ) : null}
    </div>
  );
}
