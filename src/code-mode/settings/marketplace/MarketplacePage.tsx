import { useRef, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useWorkspaceState } from '../../app/workspaceRoot.ts';
import { Button, Input } from '../../ui/index.ts';
import {
  MARKETPLACE_PAGE_SIZE, marketplaceSectionsFromContext, remainingCount, visiblePlugins,
  type MarketplacePlugin,
} from './marketplaceData.ts';
import MarketplaceDetail from './MarketplaceDetail.tsx';
import { AddButton, PluginTile } from './PluginBits.tsx';
import { SKILL_CATALOG_CHANGED, useProjectContext } from '../useProjectContext.ts';
import '../settings.css';
import './marketplace.css';

type Scope = 'all' | 'personal';

export interface MarketplacePageProps {
  folderName: string;
  /** "Manage" returns to the Customize lists. */
  onManage(): void;
}

function discoverPlugins(plugins: MarketplacePlugin[]): MarketplacePlugin[] {
  return plugins.slice(0, 3);
}

export default function MarketplacePage({ folderName, onManage }: MarketplacePageProps) {
  void folderName;
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<MarketplacePlugin | null>(null);
  const discoverRef = useRef<HTMLDivElement>(null);
  const contextState = useProjectContext();
  const { root } = useWorkspaceState();
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ error: boolean; text: string }>();

  async function importSkill(): Promise<void> {
    if (!root || importing) return;
    setImporting(true);
    setImportResult(undefined);
    try {
      const name = await invoke<string | null>('agent_install_skill_folder', { root });
      if (name) {
        setScope('all');
        setImportResult({ error: false, text: `Installed /${name} in this workspace.` });
        window.dispatchEvent(new Event(SKILL_CATALOG_CHANGED));
      }
    } catch (error) {
      setImportResult({ error: true, text: String(error) });
    } finally {
      setImporting(false);
    }
  }

  const context = contextState.status === 'ready' ? contextState.context : null;
  const sections = context ? marketplaceSectionsFromContext(scope === 'personal'
    ? { skills: context.skills.filter((skill) => skill.scope === 'user'), mcpServers: [] }
    : context).filter((section) => scope === 'all' || section.id === 'skills') : [];
  const discover = sections.length > 0 ? discoverPlugins(sections[0].plugins) : [];

  return (
    <div className="cm-marketplace">
      <div className="cm-marketplace-inner">
        {selected ? (
          <MarketplaceDetail plugin={selected} onBack={() => setSelected(null)} />
        ) : (
          <>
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
              {root ? <Button onClick={() => void importSkill()} disabled={importing}>
                {importing ? 'Importing…' : 'Import skill'}
              </Button> : null}
              <Button className="cm-mp-manage" onClick={onManage}>Manage</Button>
            </div>

            {importResult ? <p className="cm-mp-empty" role={importResult.error ? 'alert' : 'status'}>{importResult.text}</p> : null}
            <div className="cm-mp-scopes" role="group" aria-label="Marketplace scope">
              <button
                type="button"
                className={`cm-customize-tab${scope === 'all' ? ' cm-customize-tab--active' : ''}`}
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
              >
                All
              </button>
              <button
                type="button"
                className={`cm-customize-tab${scope === 'personal' ? ' cm-customize-tab--active' : ''}`}
                aria-pressed={scope === 'personal'}
                onClick={() => setScope('personal')}
              >
                Personal
              </button>
            </div>

            {contextState.status === 'unavailable' ? (
              <p className="cm-mp-empty" role="status">
                Marketplace isn’t available outside the desktop app.
              </p>
            ) : contextState.status === 'loading' ? (
              <p className="cm-mp-empty" role="status">Loading project context…</p>
            ) : contextState.status === 'error' ? (
              <p className="cm-mp-empty" role="alert">
                Couldn’t load project context: {contextState.error}
              </p>
            ) : (
              <>
                {discover.length > 0 ? (
                  <section className="cm-mp-section">
                    <h2 className="cm-mp-section-title">Discover</h2>
                    <div className="cm-mp-discover-wrap">
                      <div className="cm-mp-discover" ref={discoverRef}>
                        {discover.map((plugin) => (
                          <button
                            key={plugin.id}
                            type="button"
                            className="cm-mp-discover-card"
                            onClick={() => setSelected(plugin)}
                          >
                            <PluginTile plugin={plugin} />
                            <span className="cm-mp-discover-text">
                              <span className="cm-mp-plugin-name">{plugin.name}</span>
                              <span className="cm-mp-plugin-desc">{plugin.description}</span>
                              <span className="cm-mp-publisher">Local</span>
                            </span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="cm-mp-discover-next"
                        aria-label="Scroll Discover"
                        onClick={() =>
                          discoverRef.current?.scrollBy({ left: 300, behavior: 'smooth' })}
                      >
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </section>
                ) : null}

                {sections.map((section) => {
                  const rows = visiblePlugins(section, query, Boolean(expanded[section.id]));
                  const remaining = remainingCount(section, query, Boolean(expanded[section.id]));
                  if (query.trim() !== '' && rows.length === 0) return null;
                  return (
                    <section key={section.id} className="cm-mp-section" aria-label={section.title}>
                      <div className="cm-mp-section-head">
                        <h2 className="cm-mp-section-title">{section.title} <span className="cm-customize-count">{section.total}</span></h2>
                      </div>
                      {section.plugins.length === 0 ? (
                        <p className="cm-mp-empty">
                          {section.id === 'skills'
                            ? scope === 'personal' ? 'No personal skills found.' : 'No skills found.'
                            : 'No MCP servers were discovered in .cursor/mcp.json for this project.'}
                        </p>
                      ) : (
                        <div className="cm-mp-grid">
                          {rows.map((plugin) => (
                            <div key={plugin.id} className="cm-mp-row">
                              <button
                                type="button"
                                className="cm-mp-row-main"
                                aria-label={`Open ${plugin.name}`}
                                onClick={() => setSelected(plugin)}
                              >
                                <PluginTile plugin={plugin} />
                                <span className="cm-mp-row-text">
                                  <span className="cm-mp-plugin-name">{plugin.name}</span>
                                  <span className="cm-mp-plugin-desc">{plugin.description}</span>
                                </span>
                              </button>
                              <AddButton plugin={plugin} />
                            </div>
                          ))}
                        </div>
                      )}
                      {remaining > 0 ? (
                        <button
                          type="button"
                          className="cm-customize-showmore"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [section.id]: true }))}
                        >
                          Show {remaining} more
                        </button>
                      ) : null}
                      {expanded[section.id] && section.total > rows.length && query === '' ? (
                        <button
                          type="button"
                          className="cm-customize-showmore"
                          onClick={() =>
                            setExpanded((prev) => ({ ...prev, [section.id]: false }))}
                        >
                          Show less
                        </button>
                      ) : null}
                      {expanded[section.id] && section.total > MARKETPLACE_PAGE_SIZE && query === '' ? (
                        <p className="cm-mp-empty">Showing all {section.total} discovered items.</p>
                      ) : null}
                    </section>
                  );
                })}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
