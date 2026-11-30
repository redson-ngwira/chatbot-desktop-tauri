import { kinds, type Filters, type Kind } from './types';
export type LibraryLocation = {
  fileId: string | null;
  filters: Filters;
  view: 'grid' | 'list';
  section?: 'files' | 'folders';
};
export const defaultFilters: Filters = {
  search: '',
  kind: 'all',
  origin: 'all',
  sort: 'newest',
  starred: false,
};
export function isLibraryPath(path: string) {
  return /^\/library(?:\/[a-f0-9]{32})?\/?$/.test(path);
}
export function readLibraryLocation(url: URL): LibraryLocation {
  const params = url.searchParams;
  const kind = params.get('kind');
  let view: 'grid' | 'list' = 'grid';
  try {
    view = localStorage.getItem('chat:library-layout') === 'list' ? 'list' : 'grid';
  } catch {}
  if (params.has('view')) view = params.get('view') === 'list' ? 'list' : 'grid';
  return {
    section: params.get('tab') === 'folders' ? 'folders' : 'files',
    fileId: url.pathname.match(/^\/library\/([a-f0-9]{32})\/?$/)?.[1] || null,
    view,
    filters: {
      folderId: /^[a-f0-9]{32}$/.test(params.get('folder') || '')
        ? params.get('folder')!
        : undefined,
      search: (params.get('q') || '').slice(0, 200),
      kind: kinds.some((k) => k.id === kind) ? (kind as Kind) : 'all',
      origin:
        params.get('source') === 'generated'
          ? 'generated'
          : params.get('source') === 'uploaded'
            ? 'uploaded'
            : 'all',
      sort:
        params.get('sort') === 'name'
          ? 'name'
          : params.get('sort') === 'oldest'
            ? 'oldest'
            : 'newest',
      starred: params.get('favorites') === '1',
    },
  };
}
export function libraryURL(value: LibraryLocation) {
  const query = new URLSearchParams();
  if (value.section === 'folders') query.set('tab', 'folders');
  if (value.filters.folderId) query.set('folder', value.filters.folderId);
  if (value.filters.kind !== 'all') query.set('kind', value.filters.kind);
  if (value.filters.search.trim()) query.set('q', value.filters.search.slice(0, 200));
  if (value.filters.origin !== 'all') query.set('source', value.filters.origin);
  if (value.filters.sort !== 'newest') query.set('sort', value.filters.sort);
  if (value.filters.starred) query.set('favorites', '1');
  query.set('view', value.view);
  const file = value.fileId && /^[a-f0-9]{32}$/.test(value.fileId) ? '/' + value.fileId : '';
  return '/library' + file + (query.size ? '?' + query.toString() : '');
}
