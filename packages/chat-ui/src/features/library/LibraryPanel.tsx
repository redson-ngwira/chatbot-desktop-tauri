import { useState } from 'react';
import { Library, Upload } from 'lucide-react';
import type { CreationMode } from '../../shared/types';
import { fileSize } from '../../shared/lib/fileSize';
import type { LibraryState } from './useLibrary';
import { useLibraryUpload } from './useLibraryUpload';
import LibraryToolbar from './LibraryToolbar';
import LibraryGrid from './LibraryGrid';
import LibraryFolders from './LibraryFolders';
import LibraryUploadTray from './LibraryUploadTray';
import { useLibraryFolders } from './useLibraryFolders';
export default function LibraryPanel({
  state,
  userId,
  busy,
  onOpen,
  onCreate,
  canImage,
  onWorking,
  page = false,
  layout: pageLayout,
  onLayout,
  section = 'files',
  onSection,
}: {
  state: LibraryState;
  userId: string;
  busy: boolean;
  onOpen: (id: string) => void;
  onCreate: (mode: CreationMode) => void;
  canImage: boolean;
  onWorking: (value: boolean) => void;
  page?: boolean;
  section?: 'files' | 'folders';
  onSection?: (value: 'files' | 'folders') => void;
  layout?: 'grid' | 'list';
  onLayout?: (value: 'grid' | 'list') => void;
}) {
  const [storedLayout, setLayout] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem('chat:library-layout') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const layout = pageLayout ?? storedLayout;
  const folders = useLibraryFolders(userId);
  const [creating, setCreating] = useState(false);
  const showFolders = page && folders.enabled && section === 'folders';
  const folder = folders.items.find((f) => f.id === state.filters.folderId);
  const [error, setError] = useState('');
  const upload = useLibraryUpload(
    userId,
    onWorking,
    page ? () => {} : onOpen,
    state.filters.folderId,
  );
  const chooseLayout = (value: 'grid' | 'list') => {
    setLayout(value);
    onLayout?.(value);
    try {
      localStorage.setItem('chat:library-layout', value);
    } catch {}
  };
  const filtered =
    state.filters.kind !== 'all' ||
    state.filters.origin !== 'all' ||
    state.filters.starred ||
    !!state.query.trim();
  const clear = () => {
    state.setQuery('');
    state.setFilters({
      search: '',
      kind: 'all',
      origin: 'all',
      sort: 'newest',
      starred: false,
      folderId: state.filters.folderId,
    });
  };
  return (
    <section className="library-panel">
      {page && (
        <header className="library-page-heading">
          <h1>
            {state.filters.folderId ? (
              <>
                <button onClick={() => state.setFilters({ ...state.filters, folderId: undefined })}>
                  Library
                </button>
                <span aria-hidden="true">›</span>
                {folder?.name || 'Folder'}
              </>
            ) : (
              'Library'
            )}
          </h1>
        </header>
      )}
      <LibraryToolbar
        state={state}
        layout={layout}
        setLayout={chooseLayout}
        onUpload={() => upload.picker.current?.click()}
        uploading={upload.uploading}
        busy={busy}
        page={page}
        onCreate={onCreate}
        canImage={canImage}
        folders={page && folders.enabled}
        section={section}
        onSection={(value) => {
          onSection?.(value);
          if (value === 'folders') state.setFilters({ ...state.filters, folderId: undefined });
        }}
        onNewFolder={() => {
          onSection?.('folders');
          state.setFilters({ ...state.filters, folderId: undefined });
          setCreating(true);
        }}
      />
      <input
        type="file"
        hidden
        multiple
        ref={upload.picker}
        disabled={busy || upload.uploading}
        accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.wav,.mp3,.m4a,.ogg,.webm,.flac,.aac,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.go,.html,.css,.sql,.yaml,.yml,.xml,.log,.rs,.java,.c,.cpp,.sh"
        onChange={(e) => {
          void upload.upload(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      <LibraryUploadTray
        entries={upload.entries}
        uploading={upload.uploading}
        onCancel={upload.cancel}
        onDismiss={upload.dismiss}
      />
      {(upload.error || error) && (
        <p className="form-error" role="alert">
          {upload.error || error}{' '}
          <button
            onClick={() => {
              setError('');
              state.reload();
            }}
          >
            Reload library
          </button>
        </p>
      )}
      {showFolders ? (
        <LibraryFolders
          state={folders}
          busy={busy || upload.uploading}
          onWorking={onWorking}
          creating={creating}
          query={state.query}
          sort={state.filters.sort}
          layout={layout}
          onClear={() => state.setQuery('')}
          onCreated={() => setCreating(false)}
          onOpen={(id) => {
            state.setFilters({
              ...state.filters,
              folderId: id,
              search: '',
              kind: 'all',
              origin: 'all',
              starred: false,
            });
            state.setQuery('');
            onSection?.('files');
          }}
        />
      ) : (
        <>
          {state.loading && (
            <div className="library-loading-state" role="status">
              <span className="sr-only">Loading your library…</span>
              <div className={`library-skeletons ${layout}`} aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i}>
                    <span />
                    <i />
                  </div>
                ))}
              </div>
            </div>
          )}
          {state.error && (
            <p className="form-error" role="alert">
              {state.error} <button onClick={state.retry}>Try again</button>
            </p>
          )}
          {!state.loading && !state.error && !state.items.length && (
            <div className="library-empty">
              <div className="library-empty-symbol">
                <Library size={36} strokeWidth={1.3} />
              </div>
              <h2>{filtered ? 'No matching files' : 'Your library is empty'}</h2>
              <p>
                {filtered
                  ? 'Try another search or clear your filters.'
                  : 'Keep uploaded files and work you create in chat together.'}
              </p>
              {filtered ? (
                <button className="secondary-button" onClick={clear}>
                  Clear filters
                </button>
              ) : (
                <button
                  className="library-new-button"
                  disabled={busy || upload.uploading}
                  onClick={() => upload.picker.current?.click()}
                >
                  <Upload size={16} />
                  Upload files
                </button>
              )}
            </div>
          )}
          <LibraryGrid
            items={state.items}
            layout={layout}
            userId={userId}
            busy={busy || upload.uploading}
            onOpen={onOpen}
            onError={setError}
            sort={state.filters.sort}
            groupByDate={page}
          />
          {state.hasMore && (
            <button
              className="secondary-button library-load-more"
              disabled={state.loading || state.loadingMore}
              onClick={() => void state.loadMore()}
            >
              {state.loadingMore ? 'Loading…' : 'Load more files'}
            </button>
          )}
        </>
      )}
      <footer className="library-storage">
        <details>
          <summary>
            {state.stats
              ? `${state.stats.count} files, ${fileSize(state.stats.bytes)} used`
              : 'Storage details'}
          </summary>
          {state.stats ? (
            <div className="library-summary">
              <span>
                {state.stats.count} of {state.stats.maxFiles} files
              </span>
              <span>
                {fileSize(state.stats.bytes)} of {fileSize(state.stats.maxBytes)}
              </span>
              <progress
                aria-label="File storage used"
                value={state.stats.bytes}
                max={state.stats.maxBytes}
              />
            </div>
          ) : (
            <span>{state.statsError || 'Loading storage totals…'}</span>
          )}
          {state.statsError && <button onClick={state.reload}>Retry storage totals</button>}
          <p className="field-help">
            Files are private to your account. Conversation and project references keep their linked
            files available.
          </p>
        </details>
      </footer>
    </section>
  );
}
