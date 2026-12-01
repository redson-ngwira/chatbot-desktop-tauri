import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FileText, Folder, Grid2X2, Image, List, Plug, Presentation as PresentationIcon, Search, SlidersHorizontal, Upload } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';
import { subscribeLibrary } from './events';
import { clientFetch } from '../../shared/lib/client';
import FilterMenu from './FilterMenu';
import Folders from './Folders';
import { GridSkeleton, ListSkeleton } from './Skeletons';
import Card from './Card';
import FileList from './FileList';
import type { CreationMode } from '../../shared/types';
import type { LibraryFile } from '../library/types';
import './library-home.css';

type Tab = 'suggested' | 'favorites' | 'folders' | 'images' | 'all';
type Filter = { kind: string; starred: boolean; origin: string; sort: string; search: string };

const TABS: { id: Tab; label: string }[] = [
  { id: 'suggested', label: 'Suggested' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'folders', label: 'Folders' },
  { id: 'images', label: 'Images' },
  { id: 'all', label: 'All' },
];

export default function LibraryHome({
  userId,
  filter,
  onFilter,
  onOpen,
  onCreate,
}: {
  userId: string;
  filter: Filter;
  onFilter: (value: Filter) => void;
  onOpen: (id: string) => void;
  onCreate: (mode: CreationMode) => void;
}) {
  const [items, setItems] = useState<LibraryFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [tab, setTab] = useState<Tab>('suggested');
  const [filterMenu, setFilterMenu] = useState(false);
  const [newMenu, setNewMenu] = useState(false);
  const [fileKind, setFileKind] = useState('all');
  const [origin, setOrigin] = useState('all');
  const uploadInput = useRef<HTMLInputElement>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError('');
    try {
      const result = await libraryAPI.list(
        {
          kind: 'all',
          starred: tab === 'favorites',
          origin,
          sort: 'newest',
          search: query,
          limit: 24,
          after: '',
          folderId: '',
        },
        signal,
      );
      if (!signal?.aborted) setItems(result.items);
    } catch (failure) {
      if (!signal?.aborted) {
        setItems([]);
        setError(failure instanceof Error ? failure.message : 'Could not load the library.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [tab, query, userId, origin]);

  useEffect(() => subscribeLibrary(userId, () => void load()), [userId]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    for (const file of Array.from(files)) {
      const form = new FormData();
      form.append('file', file);
      try {
        const response = await clientFetch('/api/uploads', { method: 'POST', body: form });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `Upload failed (${response.status}).`);
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : 'Upload failed.');
        break;
      }
    }
    await load();
  }

  const visible = useMemo(
    () =>
      items.filter((file) => {
        if (tab === 'images' && !file.mime.startsWith('image/')) return false;
        if (fileKind === 'images') return file.mime.startsWith('image/');
        if (fileKind === 'documents')
          return file.mime.includes('wordprocessing') || file.mime.startsWith('text/') || file.mime === 'application/json';
        if (fileKind === 'spreadsheets') return file.mime.includes('spreadsheet');
        if (fileKind === 'presentations') return file.mime.includes('presentation');
        if (fileKind === 'pdfs') return file.mime === 'application/pdf';
        return true;
      }),
    [items, tab, fileKind],
  );

  function selectTab(next: Tab) {
    setTab(next);
    if (next !== 'folders') onFilter({ ...filter, kind: next === 'images' ? 'images' : 'all', starred: next === 'favorites' });
  }

  return (
    <div className="libnew-page">
      <header className="libnew-top">
        <h1>Library</h1>
        <div className="libnew-tools">
          <button className="libnew-icon" aria-label="Filter" onClick={() => setFilterMenu(!filterMenu)}>
            <SlidersHorizontal size={17} />
          </button>
          {filterMenu && (
            <FilterMenu
              kind={fileKind}
              origin={origin}
              onKind={setFileKind}
              onOrigin={setOrigin}
            />
          )}
          <div className="libnew-layout">
            <button aria-label="Grid view" className={layout === 'grid' ? 'is-active' : ''} onClick={() => setLayout('grid')}><Grid2X2 size={17} /></button>
            <button aria-label="List view" className={layout === 'list' ? 'is-active' : ''} onClick={() => setLayout('list')}><List size={17} /></button>
          </div>
          <label className="libnew-search">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search library" aria-label="Search library" />
          </label>
          <div className="libnew-new-wrap">
            <button className="libnew-new" onClick={() => setNewMenu(!newMenu)}>New <ChevronDown size={14} /></button>
            {newMenu && (
              <div className="libnew-menu libnew-new-menu">
                <span className="libnew-menu-label">Create new</span>
                <button onClick={() => onCreate('markdown')}><FileText size={15} /> Note</button>
                <button onClick={() => onCreate('image')}><Image size={15} /> Image</button>
                <button onClick={() => onCreate('docx')}><FileText size={15} /> Document</button>
                <button onClick={() => onCreate('xlsx')}><Grid2X2 size={15} /> Spreadsheet</button>
                <button onClick={() => onCreate('pptx')}><PresentationIcon size={15} /> Presentation</button>
                <button disabled><Folder size={15} /> Folder</button>
                <span className="libnew-menu-sep" />
                <button onClick={() => uploadInput.current?.click()}><Upload size={15} /> Upload files</button>
                <button disabled><Plug size={15} /> Connect a plugin</button>
              </div>
            )}
          </div>
          <button className="libnew-icon" aria-label="More filters"><SlidersHorizontal size={17} /></button>
        </div>
      </header>
      <nav className="libnew-tabs" aria-label="File categories">
        {TABS.map(({ id, label }) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => selectTab(id)}>{label}</button>
        ))}
      </nav>
      <input
        ref={uploadInput}
        type="file"
        multiple
        hidden
        aria-label="Upload files"
        onChange={(event) => {
          void upload(event.target.files);
          event.target.value = '';
        }}
      />
      {tab === 'folders' && (
        <Folders
          files={visible}
          onOpen={onOpen}
          userId={userId}
          busy={loading}
          onError={setError}
        />
      )}
      {loading ? (
        layout === 'grid' ? <GridSkeleton /> : <ListSkeleton />
      ) : (
        <>
          {error && (
            <p className="form-error" role="alert">
              {error} <button onClick={() => void load()}>Retry</button>
            </p>
          )}
          {!error && !visible.length && <p role="status">No files yet.</p>}
          {layout === 'grid' ? (
            <div className="libnew-grid">
              {visible.map((file) => (
                <Card
                  key={file.id}
                  file={file}
                  onOpen={() => onOpen(file.id)}
                  userId={userId}
                  busy={loading}
                  onError={setError}
                />
              ))}
            </div>
          ) : (
            <FileList
              files={visible}
              onOpen={onOpen}
              userId={userId}
              busy={loading}
              onError={setError}
            />
          )}
        </>
      )}
    </div>
  );
}
