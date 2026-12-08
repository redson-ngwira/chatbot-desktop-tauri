import { ChevronDown, MoreHorizontal, Plus } from 'lucide-react';
import { Button } from '../ui/index.ts';
import {
  filterCustomizeItems,
  type CustomizeItem, type CustomizeTab, type ItemSection,
} from './customizeData.ts';

export interface SelectedItem { sectionId: string; item: CustomizeItem }

/**
 * One titled Customize section (Cursor screenshots 00_07_29+): group
 * header with total (and "+ New" on User sections), row card, and the
 * collapsed "Show N more" tail when the fixture total exceeds the
 * sampled rows. Rules rows are name-only, per the screenshot.
 */
export default function ItemSectionBlock({
  section, tab, query, expanded, selected, TabIcon, onToggleExpand, onNew, onSelect,
}: {
  section: ItemSection;
  tab: CustomizeTab;
  query: string;
  expanded: boolean;
  selected: SelectedItem | null;
  TabIcon: typeof import('lucide-react').List;
  onToggleExpand(): void;
  onNew?: () => void;
  onSelect(item: CustomizeItem): void;
}) {
  const filtered = filterCustomizeItems(section.items, query);
  const collapsible = section.total > section.items.length;
  const rows = query !== '' || !collapsible || expanded ? filtered : filtered.slice(0, 5);
  const headingCount = query !== '' ? filtered.length : section.total;
  const remaining = section.total - rows.length;

  return (
    <section className="cm-customize-section">
      <div className="cm-customize-grouphead">
        <span>{section.title} <span className="cm-customize-count">{headingCount}</span></span>
        {onNew ? (
          <Button variant="outline" size="sm" onClick={onNew}>
            <Plus size={13} aria-hidden="true" />
            New
          </Button>
        ) : null}
      </div>
      {rows.length > 0 ? (
        <>
        <div className="cm-customize-card">
          {rows.map((item, i) => {
            const active = selected?.sectionId === section.id && selected.item === item;
            return (
              <div
                key={`${item.name}-${i}`}
                className={`cm-customize-row${active ? ' cm-customize-row--active' : ''}`}
              >
                <button
                  type="button"
                  className="cm-customize-row-main"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onSelect(item)}
                >
                  <span className="cm-customize-row-icon" aria-hidden="true">
                    <TabIcon size={14} />
                  </span>
                  <span className="cm-customize-row-text">
                    <span className="cm-customize-row-name">{item.name}</span>
                    {tab !== 'Rules' ? (
                      <span className="cm-customize-row-desc">{item.description}</span>
                    ) : null}
                  </span>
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
        </div>
          {remaining > 0 && query === '' ? (
            <button type="button" className="cm-customize-showmore" onClick={onToggleExpand}>
              {expanded ? 'Show less' : `Show ${remaining} more`}
              <ChevronDown
                size={13}
                aria-hidden="true"
                style={{ transform: expanded ? 'rotate(180deg)' : undefined }}
              />
            </button>
          ) : null}
        </>
      ) : (
        <p className="cm-customize-empty">
          {query !== '' ? 'No matching items.' : ''}
        </p>
      )}
    </section>
  );
}
