import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, FileText, Grid2X2, Image, List, MoreHorizontal, Music, Search, Sheet, SlidersHorizontal, Upload } from 'lucide-react';
import { libraryAPI } from '../../shared/graphql/library';
import { clientFetch } from '../../shared/lib/client';
import { useFileURL } from '../../shared/ui/PrivateMedia';
import DownloadLink from '../../shared/ui/DownloadLink';
import type { CreationMode } from '../../shared/types';
import type { LibraryFile } from '../library/types';
import './library.css';

type Tab = 'suggested' | 'favorites' | 'folders' | 'images' | 'all';
type Filter = { kind: string; starred: boolean; origin: string; sort: string; search: string };

const TABS: { id: Tab; label: string }[] = [
  { id: 'suggested', label: 'Suggested' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'folders', label: 'Folders' },
  { id: 'images', label: 'Images' },
  { id: 'all', label: 'All' },
];

function iconFor(file: LibraryFile) {
  if (file.mime.startsWith('audio/')) return Music;
  if (file.mime.includes('spreadsheet')) return Sheet;
  if (file.mime.startsWith('image/')) return Image;
  return FileText;
}

function Card({ file, onOpen }: { file: LibraryFile; onOpen: () => void }) {
  const media = useFileURL(`/api/uploads/${file.id}`);
  const [menu, setMenu] = useState(false);
  const Icon = iconFor(file);
  const isImage = file.mime.startsWith('image/');
  return (
    <article className="libnew-card">
      {!isImage && (
        <div className="libnew-card-head">
          <Icon size={14} />
          <button className="libnew-card-name" onClick={onOpen} title={file.name}>{file.name}</button>
          <button aria-label={`Options for ${file.name}`} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={16} />
          </button>
        </div>
      )}
      <button className="libnew-card-visual" onClick={onOpen} aria-label={`Open ${file.name}`}>
        {isImage && media.url ? (
          <img src={media.url} alt={file.name} />
        ) : (
          <Icon size={54} strokeWidth={1.3} />
        )}
        <span className="libnew-checkbox" />
        {isImage && (
          <span className="libnew-image-menu" onClick={(event) => { event.stopPropagation(); setMenu(!menu); }}>
            <MoreHorizontal size={16} />
          </span>
        )}
      </button>
      {menu && isImage && (
        <div className="libnew-card-menu" onMouseLeave={() => setMenu(false)}>
          <button disabled>Share</button>
          <button disabled>Rename</button>
          <DownloadLink href={`/api/uploads/${file.id}`} download={file.name}>Download</DownloadLink>
          <button disabled>Add to Favorites</button>
          <button disabled>Move to folder</button>
          <button className="danger" disabled>Delete</button>
        </div>
      )}
    </article>
  );
}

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
  const uploadInput = useRef<HTMLInputElement>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError('');
    try {
      const result = await libraryAPI.list(
        {
          kind: tab === 'images' ? 'images' : 'all',
          starred: tab === 'favorites',
          origin: 'all',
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
  }, [tab, query, userId]);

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

  const visible = useMemo(() => items, [items]);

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
            <div className="libnew-menu">
              {['All sources', 'Generated', 'Uploaded'].map((label) => (
                <button key={label}>{label} {label === 'All sources' && <Check size={13} />}</button>
              ))}
            </div>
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
                <button onClick={() => uploadInput.current?.click()}><Upload size={15} /> Upload files</button>
                <button onClick={() => onCreate('docx')}>Document</button>
                <button onClick={() => onCreate('xlsx')}>Spreadsheet</button>
                <button onClick={() => onCreate('pptx')}>PowerPoint presentation</button>
                <button onClick={() => onCreate('image')}>Image</button>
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
      {loading && <p role="status">Loading library…</p>}
      {error && (
        <p className="form-error" role="alert">
          {error} <button onClick={() => void load()}>Retry</button>
        </p>
      )}
      {!loading && !error && !visible.length && <p role="status">No files yet.</p>}
      <div className={`libnew-grid libnew-${layout}`}>
        {visible.map((file) => (
          <Card key={file.id} file={file} onOpen={() => onOpen(file.id)} />
        ))}
      </div>
    </div>
  );
}
