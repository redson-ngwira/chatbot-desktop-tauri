import * as Dropdown from '@radix-ui/react-dropdown-menu';
import {
  Check,
  ChevronDown,
  FolderPlus,
  FilePlus2,
  Grid2X2,
  Globe,
  Image,
  List,
  Presentation,
  Search,
  Sheet,
  SlidersHorizontal,
  Star,
  Upload,
} from 'lucide-react';
import type { CreationMode } from '../../shared/types';
import type { LibraryState } from './useLibrary';
import { kinds, type Filters } from './types';
export default function LibraryToolbar({
  state,
  layout,
  setLayout,
  onUpload,
  uploading,
  busy,
  onCreate,
  canImage,
  page = false,
  folders = false,
  section = 'files',
  onSection,
  onNewFolder,
}: {
  state: LibraryState;
  layout: 'grid' | 'list';
  setLayout: (value: 'grid' | 'list') => void;
  onUpload: () => void;
  uploading: boolean;
  busy: boolean;
  onCreate?: (mode: CreationMode) => void;
  canImage?: boolean;
  page?: boolean;
  folders?: boolean;
  section?: 'files' | 'folders';
  onSection?: (value: 'files' | 'folders', filters: Filters) => void;
  onNewFolder?: () => void;
}) {
  const { filters, setFilters } = state;
  return (
    <div className="library-browse-tools">
      <div className="library-toolbar">
        <label className="library-search">
          <Search size={16} />
          <input
            type="search"
            autoFocus={!page}
            data-autofocus={!page || undefined}
            aria-label={section === 'folders' ? 'Search folder names' : 'Search file names'}
            placeholder={
              section === 'folders'
                ? 'Search folders'
                : filters.folderId
                  ? 'Search folder'
                  : 'Search library'
            }
            maxLength={200}
            value={state.query}
            onChange={(e) => state.setQuery(e.target.value)}
          />
        </label>
        <div className="library-layout" role="group" aria-label="Library layout">
          <button
            type="button"
            className="icon-button"
            aria-label="Grid view"
            title="Grid view"
            aria-pressed={layout === 'grid'}
            onClick={() => setLayout('grid')}
          >
            <Grid2X2 size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="List view"
            title="List view"
            aria-pressed={layout === 'list'}
            onClick={() => setLayout('list')}
          >
            <List size={18} />
          </button>
        </div>
        <Dropdown.Root>
          <Dropdown.Trigger asChild>
            <button
              type="button"
              className={`icon-button library-filter-trigger ${filters.origin !== 'all' || filters.sort !== 'newest' ? 'is-filtered' : ''}`}
              aria-label="Filter and sort library"
              title="Filter and sort"
            >
              <SlidersHorizontal size={18} />
            </button>
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content className="library-menu" align="end" sideOffset={8}>
              {!page && section !== 'folders' && (
                <>
                  <Dropdown.Label className="library-menu-label">Source</Dropdown.Label>
                  <Dropdown.RadioGroup
                    value={filters.origin}
                    onValueChange={(origin) =>
                      setFilters({ ...filters, origin: origin as typeof filters.origin })
                    }
                  >
                    {[
                      ['all', 'All sources'],
                      ['generated', 'Generated'],
                      ['uploaded', 'Uploaded'],
                    ].map(([value, label]) => (
                      <Dropdown.RadioItem key={value} value={value}>
                        <span>{label}</span>
                        <Dropdown.ItemIndicator>
                          <Check size={15} />
                        </Dropdown.ItemIndicator>
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                  <Dropdown.Separator />
                </>
              )}
              <Dropdown.Label className="library-menu-label">Sort by</Dropdown.Label>
              <Dropdown.RadioGroup
                value={filters.sort}
                onValueChange={(sort) =>
                  setFilters({ ...filters, sort: sort as typeof filters.sort })
                }
              >
                {[
                  ['newest', 'Newest first'],
                  ['oldest', 'Oldest first'],
                  ['name', 'Name'],
                ].map(([value, label]) => (
                  <Dropdown.RadioItem key={value} value={value}>
                    <span>{label}</span>
                    <Dropdown.ItemIndicator>
                      <Check size={15} />
                    </Dropdown.ItemIndicator>
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
        <button
          type="button"
          className="library-upload-button"
          onClick={onUpload}
          disabled={uploading || busy}
        >
          <Upload size={16} />
          <span>{uploading ? 'Uploading…' : 'Upload files'}</span>
        </button>
        {page && onCreate && (
          <Dropdown.Root>
            <Dropdown.Trigger asChild>
              <button type="button" className="library-new-button" disabled={busy || uploading}>
                New
                <ChevronDown size={14} />
              </button>
            </Dropdown.Trigger>
            <Dropdown.Portal>
              <Dropdown.Content className="library-menu" align="end" sideOffset={8}>
                {folders && (
                  <>
                    <Dropdown.Item onSelect={onNewFolder}>
                      <FolderPlus size={17} />
                      Folder
                    </Dropdown.Item>
                    <Dropdown.Separator />
                  </>
                )}
                <Dropdown.Item onSelect={() => onCreate('docx')}>
                  <FilePlus2 size={17} />
                  Document
                </Dropdown.Item>
                <Dropdown.Item onSelect={() => onCreate('markdown')}>
                  <FilePlus2 size={17} />
                  Markdown document
                </Dropdown.Item>
                <Dropdown.Item onSelect={() => onCreate('xlsx')}>
                  <Sheet size={17} />
                  Spreadsheet
                </Dropdown.Item>
                <Dropdown.Item onSelect={() => onCreate('pptx')}>
                  <Presentation size={17} />
                  PowerPoint presentation
                </Dropdown.Item>
                <Dropdown.Item onSelect={() => onCreate('website')}>
                  <Globe size={17} />
                  Website ZIP
                </Dropdown.Item>
                <Dropdown.Item disabled={!canImage} onSelect={() => onCreate('image')}>
                  <Image size={17} />
                  Image
                </Dropdown.Item>
              </Dropdown.Content>
            </Dropdown.Portal>
          </Dropdown.Root>
        )}
      </div>
      {page && section !== 'folders' && (
        <div className="library-origins" role="group" aria-label="File source">
          {(['all', 'generated', 'uploaded'] as const).map(origin => (
            <button key={origin} type="button" aria-pressed={filters.origin === origin}
              disabled={busy || uploading}
              onClick={() => setFilters({ ...filters, search: state.query, origin })}>
              {origin === 'all' ? 'Everything' : origin === 'generated' ? 'Created with AI' : 'Uploads'}
            </button>
          ))}
        </div>
      )}
      <div className="library-filters">
        <nav aria-label="File categories">
          {folders && (
            <button
              type="button"
              aria-current={section === 'folders' ? 'page' : undefined}
              disabled={busy || uploading}
              onClick={() =>
                onSection?.('folders', { ...filters, folderId: undefined, search: '' })
              }
            >
              Folders
            </button>
          )}
          {kinds.map((kind) => (
            <button
              type="button"
              key={kind.id}
              aria-current={section !== 'folders' && filters.kind === kind.id ? 'page' : undefined}
              disabled={busy || uploading}
              onClick={() => {
                const next = {
                  ...filters,
                  kind: kind.id,
                  search: section === 'folders' ? '' : state.query,
                };
                if (onSection) onSection('files', next);
                else setFilters(next);
              }}
            >
              {kind.label}
            </button>
          ))}
        </nav>
        {section !== 'folders' && (
          <button
            type="button"
            className="library-favorites"
            aria-pressed={filters.starred}
            onClick={() => setFilters({ ...filters, starred: !filters.starred })}
          >
            <Star size={15} fill={filters.starred ? 'currentColor' : 'none'} />
            <span>Favorites</span>
          </button>
        )}
      </div>
      {section !== 'folders' &&
        (filters.origin !== 'all' || filters.starred || state.query.trim() || filters.kind !== 'all' || filters.sort !== 'newest') && (
          <div className="library-applied-filters">
            <span>
              {filters.origin === 'generated'
                ? 'Generated files'
                : filters.origin === 'uploaded'
                  ? 'Uploaded files'
                  : 'All sources'}
              {filters.starred ? ' in favorites' : ''}
              {filters.kind !== 'all' && ' · ' + kinds.find(item => item.id === filters.kind)?.label}
              {filters.sort !== 'newest' && (filters.sort === 'name' ? ' · By name' : ' · Oldest first')}
            </span>
            <button
              type="button"
              onClick={() => {
                state.setQuery('');
                setFilters({ ...filters, search: '', origin: 'all', starred: false, kind: 'all', sort: 'newest' });
              }}
            >
              Clear filters
            </button>
          </div>
        )}
    </div>
  );
}
