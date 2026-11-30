import type { MemoryFieldsFragment } from '../../shared/graphql/generated';
import './overview.css';

export default function MemoryOverview({ items }: { items: MemoryFieldsFragment[] }) {
  const groups = new Map<string, MemoryFieldsFragment[]>();
  for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  return (
    <section className="memory-overview" aria-label="Memory overview">
      <header>
        <h3>What Redchats remembers</h3>
        <p>
          Tell Redchats when something changes. These saved details help carry useful context
          between conversations.
        </p>
      </header>
      {items.length === 0 ? (
        <p className="field-help">
          No saved details yet. Useful context will appear here as you chat.
        </p>
      ) : (
        [...groups].map(([category, values]) => (
          <section key={category} className="memory-overview-group">
            <h4>
              {category === 'preference'
                ? 'Your preferences'
                : category === 'project'
                  ? 'Your projects'
                  : 'About you'}
            </h4>
            <ul>
              {values.map((item) => (
                <li key={item.id}>{item.content}</li>
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}
