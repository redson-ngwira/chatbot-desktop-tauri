import { libraryURL, readLibraryLocation } from './location';
import type { Filters, LibraryFile } from './types';
import { dateGroup } from './filePresentation';
import LibraryItem from './LibraryItem';
export default function LibraryGrid({
  items,
  layout,
  userId,
  busy,
  onOpen,
  onError,
  sort = 'newest',
  groupByDate = false,
}: {
  items: LibraryFile[];
  layout: 'grid' | 'list';
  userId: string;
  busy: boolean;
  onOpen: (id: string) => void;
  onError: (error: string) => void;
  sort?: Filters['sort'];
  groupByDate?: boolean;
}) {
  if (!items.length) return null;
  const currentLocation = groupByDate ? readLibraryLocation(new URL(location.href)) : undefined;
  const groups: { name: string; items: LibraryFile[] }[] = [];
  for (const file of items) {
    const name = groupByDate && sort !== 'name' ? dateGroup(file.createdAt) : '';
    if (groups.at(-1)?.name !== name) groups.push({ name, items: [] });
    groups.at(-1)!.items.push(file);
  }
  return (
    <div className="library-groups">
      {groups.map((group, i) => (
        <section
          className="library-date-group"
          key={group.name || 'all'}
          aria-labelledby={group.name ? `library-group-${i}` : undefined}
        >
          {group.name && <h2 id={`library-group-${i}`}>{group.name}</h2>}
          {layout === 'list' && (
            <div className="library-list-heading" aria-hidden="true">
              <span>Name</span>
              <span>Type / size</span>
              <span>Added / source</span>
              <span />
            </div>
          )}
          <div
            className={`library-items library-items-${layout}`}
            role="list"
            aria-label={group.name || 'Library files'}
          >
            {group.items.map((file) => (
              <LibraryItem
                key={file.id}
                file={file}
                href={
                  currentLocation ? libraryURL({ ...currentLocation, fileId: file.id }) : undefined
                }
                userId={userId}
                busy={busy}
                onOpen={onOpen}
                onError={onError}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
