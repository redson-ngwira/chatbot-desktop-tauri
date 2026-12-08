import { useRef, useState } from 'react';
import { BadgeCheck, ChevronRight, MoreHorizontal, Plus, Search } from 'lucide-react';
import { Button, Input } from '../../ui/index.ts';
import PromoBanner from '../PromoBanner.tsx';
import {
  DISCOVER_PLUGINS, MARKETPLACE_SECTIONS, remainingCount, visiblePlugins,
  type MarketplacePlugin,
} from './marketplaceData.ts';
import MarketplaceDetail from './MarketplaceDetail.tsx';
import { AddButton, PluginTile } from './PluginBits.tsx';
import InstallDialog from './InstallDialog.tsx';
import './marketplace.css';

type Scope = 'all' | 'marketplace' | 'personal';

export interface MarketplacePageProps {
  folderName: string;
  /** "Manage" returns to the Customize lists. */
  onManage(): void;
}

/**
 * Marketplace browse (screenshots 00_15_41+): scope pills, Discover
 * cards, category sections with Add actions and Show-more tails, full
 * plugin detail pages, and the install-scope dialog. Preview-local
 * state only; "installed" flips page state, it installs nothing.
 */
export default function MarketplacePage({ folderName, onManage }: MarketplacePageProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<MarketplacePlugin | null>(null);
  const [installFor, setInstallFor] = useState<MarketplacePlugin | null>(null);
  const discoverRef = useRef<HTMLDivElement>(null);

  const markInstalled = (id: string) => {
    setAddedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setInstallFor(null);
  };

  return (
    <div className="cm-marketplace">
      <div className="cm-marketplace-inner">
        {selected ? (
          <MarketplaceDetail
            plugin={selected}
            added={addedIds.includes(selected.id)}
            onBack={() => setSelected(null)}
            onAdd={() => setInstallFor(selected)}
          />
        ) : (
          <>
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
              <Button className="cm-mp-manage" onClick={onManage}>Manage</Button>
            </div>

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
                className={`cm-customize-tab${scope === 'marketplace' ? ' cm-customize-tab--active' : ''}`}
                aria-pressed={scope === 'marketplace'}
                onClick={() => setScope('marketplace')}
              >
                Redchats Marketplace
              </button>
              <button
                type="button"
                className={`cm-customize-tab${scope === 'personal' ? ' cm-customize-tab--active' : ''}`}
                aria-pressed={scope === 'personal'}
                onClick={() => setScope('personal')}
              >
                Personal
              </button>
              <Button
                variant="outline"
                size="sm"
                className="cm-mp-add-scope"
                aria-disabled="true"
                title="Adding marketplaces isn't wired in this preview"
                onClick={(event) => event.preventDefault()}
              >
                <Plus size={13} aria-hidden="true" />
                Add Marketplace
              </Button>
            </div>

            {scope === 'personal' ? (
              <p className="cm-mp-empty">
                No personal plugins yet. Plugins you add for yourself will appear here.
              </p>
            ) : (
              <>
                <section className="cm-mp-section">
                  <h2 className="cm-mp-section-title">Discover</h2>
                  <div className="cm-mp-discover-wrap">
                    <div className="cm-mp-discover" ref={discoverRef}>
                      {DISCOVER_PLUGINS.map((plugin) => (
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
                            <span className="cm-mp-publisher">
                              <BadgeCheck size={12} aria-hidden="true" />
                              {plugin.publisher}
                            </span>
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

                {MARKETPLACE_SECTIONS.map((section) => {
                  const rows = visiblePlugins(section, query, Boolean(expanded[section.id]));
                  const remaining = remainingCount(section, query, Boolean(expanded[section.id]));
                  if (query.trim() !== '' && rows.length === 0) return null;
                  return (
                    <section key={section.id} className="cm-mp-section" aria-label={section.title}>
                      <div className="cm-mp-section-head">
                        <h2 className="cm-mp-section-title">{section.title}</h2>
                        {section.id === 'ecc' ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Ecc section actions (not available in this preview)"
                            aria-disabled="true"
                            title="Section actions aren't wired in this preview"
                            onClick={(event) => event.preventDefault()}
                          >
                            <MoreHorizontal size={15} />
                          </Button>
                        ) : null}
                      </div>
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
                            <AddButton
                              plugin={plugin}
                              added={addedIds.includes(plugin.id)}
                              onAdd={setInstallFor}
                            />
                          </div>
                        ))}
                      </div>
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
                    </section>
                  );
                })}
              </>
            )}
          </>
        )}
      </div>

      {installFor ? (
        <InstallDialog
          plugin={installFor}
          folderName={folderName}
          onClose={() => setInstallFor(null)}
          onInstalled={markInstalled}
        />
      ) : null}
    </div>
  );
}
