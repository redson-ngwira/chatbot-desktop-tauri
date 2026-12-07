import { useMemo, useState } from 'react';
import {
  Blocks, Check, ChevronDown, FileText, Filter, Globe, List, ListFilter,
  Package, Search, Trash2, Zap,
} from 'lucide-react';
import { Button, Input, Separator } from '../ui/index.ts';
import {
  CUSTOMIZE_TABS, filterCustomizeItems, makeUntitledItem, nextUntitledName,
  sectionMatchesScope, sectionsForTab,
  type CustomizeItem, type CustomizeScope, type CustomizeTab, type ItemSection,
} from './customizeData.ts';
import { HOOK_EXECUTION_LOG_TOTAL, PLUGIN_DETAILS } from './customizeFixtures.ts';
import McpSections from './McpSections.tsx';
import ItemSectionBlock, { type SelectedItem } from './ItemSectionBlock.tsx';
import PromoBanner from './PromoBanner.tsx';
import PluginDetail from './PluginDetail.tsx';
import './settings.css';

const TAB_ICON: Record<CustomizeTab, typeof List> = {
  Plugins: Package, MCPs: Blocks, Skills: Zap, Subagents: Filter,
  Rules: List, Commands: Zap, Hooks: FileText,
};

const EMPTY_ADDITIONS: Record<CustomizeTab, CustomizeItem[]> = {
  Plugins: [], MCPs: [], Skills: [], Subagents: [], Rules: [], Commands: [], Hooks: [],
};

/**
 * Customize page (Cursor sidebar -> Customize; screenshots 00_07_29+):
 * centred sectioned lists (User / Plugins groups with totals and
 * "Show N more" tails), scope pill, MCP status groups, Hooks execution
 * log, and full plugin detail pages. Route-local preview state; the
 * Marketplace and row-overflow actions stay honestly disabled.
 */
export default function CustomizePage({
  initialTab = 'Rules',
  onOpenMarketplace,
}: {
  /** Tab shown on mount (host hints it, e.g. MCP panel Manage -> MCPs). */
  initialTab?: CustomizeTab;
  /** Opens the Marketplace browse page; without it the button stays disabled. */
  onOpenMarketplace?: () => void;
} = {}) {
  const [tab, setTab] = useState<CustomizeTab>(initialTab);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<CustomizeScope>('All');
  const [scopeOpen, setScopeOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [additions, setAdditions] = useState(EMPTY_ADDITIONS);
  // No initial selection: the list sits full-width (screenshots
  // 00_07_41+) until a row is clicked and the Properties rail opens.
  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [pluginItem, setPluginItem] = useState<CustomizeItem | null>(null);
  const [execLogCount, setExecLogCount] = useState(HOOK_EXECUTION_LOG_TOTAL);

  const sections = useMemo<ItemSection[]>(() => {
    const base = sectionsForTab(tab).filter((s) => sectionMatchesScope(s, scope));
    return base.map((section, idx) => (idx === 0 && additions[tab].length > 0
      ? { ...section, items: [...section.items, ...additions[tab]], total: section.total + additions[tab].length }
      : section));
  }, [tab, scope, additions]);

  function selectTab(next: CustomizeTab): void {
    setTab(next);
    setPluginItem(null);
    setSelected(null);
  }

  function handleNew(): void {
    const all = sections.flatMap((s) => s.items);
    const item = makeUntitledItem(nextUntitledName(all));
    setAdditions((prev) => ({ ...prev, [tab]: [...prev[tab], item] }));
    setQuery('');
    setSelected({ sectionId: sections[0]?.id ?? '', item });
  }

  function openPlugin(item: CustomizeItem): void {
    setPluginItem(item);
  }

  const TabIcon = TAB_ICON[tab];
  const detail = PLUGIN_DETAILS[pluginItem?.name ?? ''];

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
              detail={detail ?? {
                description: pluginItem.description,
                publisher: 'User',
                version: '—',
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

            {tab === 'MCPs' ? (
              <McpSections query={query} />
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
                  onNew={section.showNew ? handleNew : undefined}
                  onSelect={(item) => {
                    if (tab === 'Plugins') openPlugin(item);
                    else setSelected({ sectionId: section.id, item });
                  }}
                />
              ))
            )}

            {tab === 'Hooks' ? (
              <div className="cm-exec-log">
                <span className="cm-exec-log-label">Execution Log {execLogCount}</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={execLogCount === 0}
                  onClick={() => setExecLogCount(0)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Clear log
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {tab !== 'Plugins' && tab !== 'MCPs' && !pluginItem && selected ? (
        <div className="cm-customize-detail">
          <p className="cm-customize-detail-title">Properties</p>
          <dl className="cm-customize-props">
            <div className="cm-customize-prop">
              <dt><span className="cm-customize-prop-key">name</span></dt>
              <dd>{selected.item.name}</dd>
            </div>
            <div className="cm-customize-prop">
              <dt><span className="cm-customize-prop-key">description</span></dt>
              <dd>{selected.item.description}</dd>
            </div>
          </dl>
          <Separator className="cm-customize-detail-sep" />
          <p className="cm-customize-body">{selected.item.body}</p>
        </div>
      ) : null}
    </div>
  );
}

