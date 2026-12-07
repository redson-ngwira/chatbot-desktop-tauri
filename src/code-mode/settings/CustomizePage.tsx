import { useMemo, useState } from 'react';
import { AlignLeft, List, MoreHorizontal, Plus, Search } from 'lucide-react';
import { Button, Input, ScrollArea, Separator } from '../ui/index.ts';
import {
  CUSTOMIZE_FIXTURES, CUSTOMIZE_TABS, filterCustomizeItems, makeUntitledItem,
  nextUntitledName, pickCustomizeItem,
  type CustomizeItem, type CustomizeTab,
} from './customizeData.ts';
import './settings.css';

const EMPTY_ADDITIONS: Record<CustomizeTab, CustomizeItem[]> = {
  Plugins: [], MCPs: [], Skills: [], Subagents: [], Rules: [], Commands: [], Hooks: [],
};

/**
 * Customize page (Cursor sidebar -> Customize). Route-local preview state:
 * pill tabs, search filter, selection, and locally-added "untitled" rows.
 * The Marketplace button is visual-only (aria-disabled): no marketplace
 * backend is wired in this wave.
 */
export default function CustomizePage() {
  const [tab, setTab] = useState<CustomizeTab>('Rules');
  const [query, setQuery] = useState('');
  const [selectedName, setSelectedName] = useState<string | null>('accessibility');
  const [additions, setAdditions] = useState(EMPTY_ADDITIONS);

  const items = useMemo(
    () => [...CUSTOMIZE_FIXTURES[tab], ...additions[tab]],
    [tab, additions],
  );
  const visible = useMemo(() => filterCustomizeItems(items, query), [items, query]);
  const selected = pickCustomizeItem(visible, selectedName);

  function selectTab(next: CustomizeTab): void {
    setTab(next);
    setSelectedName(CUSTOMIZE_FIXTURES[next][0]?.name ?? null);
  }

  function handleNew(): void {
    const item = makeUntitledItem(nextUntitledName(items));
    setAdditions((prev) => ({ ...prev, [tab]: [...prev[tab], item] }));
    setQuery('');
    setSelectedName(item.name);
  }

  return (
    <div className="cm-customize">
      <div className="cm-customize-listcol">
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
            aria-disabled="true"
            title="Marketplace is not available in this preview"
            onClick={(event) => event.preventDefault()}
          >
            Browse Marketplace
          </Button>
        </div>

        <div className="cm-customize-tabs" role="group" aria-label="Customize categories">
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
        </div>

        <div className="cm-customize-grouphead">
          <span>User {visible.length}</span>
          <Button variant="outline" size="sm" onClick={handleNew}>
            <Plus size={13} aria-hidden="true" />
            New
          </Button>
        </div>

        <ScrollArea className="cm-customize-list">
          {visible.map((item) => {
            const active = selected !== null && item.name === selected.name;
            return (
              <div
                key={item.name}
                className={`cm-customize-row${active ? ' cm-customize-row--active' : ''}`}
              >
                <button
                  type="button"
                  className="cm-customize-row-main"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => setSelectedName(item.name)}
                >
                  <span className="cm-customize-row-icon" aria-hidden="true">
                    <List size={14} />
                  </span>
                  <span className="cm-customize-row-name">{item.name}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="cm-customize-row-more"
                  aria-label={`More actions for ${item.name} (not available in this preview)`}
                  aria-disabled="true"
                  title="More actions are not wired in this preview"
                  onClick={(event) => event.preventDefault()}
                >
                  <MoreHorizontal size={15} />
                </Button>
              </div>
            );
          })}
          {visible.length === 0 && (
            <p className="cm-customize-empty">No matching items.</p>
          )}
        </ScrollArea>
      </div>

      <div className="cm-customize-detail">
        {selected !== null ? (
          <>
            <p className="cm-customize-detail-title">Properties</p>
            <dl className="cm-customize-props">
              <div className="cm-customize-prop">
                <dt>
                  <AlignLeft size={13} aria-hidden="true" />
                  <span className="cm-customize-prop-key">name</span>
                </dt>
                <dd>{selected.name}</dd>
              </div>
              <div className="cm-customize-prop">
                <dt>
                  <AlignLeft size={13} aria-hidden="true" />
                  <span className="cm-customize-prop-key">description</span>
                </dt>
                <dd>{selected.description}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="cm-customize-addprop"
              aria-disabled="true"
              title="Adding properties is not wired in this preview"
              onClick={(event) => event.preventDefault()}
            >
              <Plus size={13} aria-hidden="true" />
              Add property
            </button>
            <Separator className="cm-customize-detail-sep" />
            <p className="cm-customize-body">{selected.body}</p>
          </>
        ) : (
          <p className="cm-customize-detail-empty">Select an item to see its properties.</p>
        )}
      </div>
    </div>
  );
}
