import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, PanelLeftOpen } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import type { Attachment, CreationMode } from '../../shared/types';
import { useLibrary } from './useLibrary';
import { useLibraryNavigation } from './useLibraryNavigation';
import LibraryPanel from './LibraryPanel';
import FileDetail from './FileDetail';
import type { Kind, LibrarySource } from './types';
import { readLibraryLocation, type LibraryLocation } from './location';
import { ThumbnailCacheProvider } from './ThumbnailCache';
import './library.css';
import './library-page.css';
export type LibraryPageOptions = {
  active: boolean;
  location: LibraryLocation;
  onLocation: (value: LibraryLocation) => void;
  onFile: (id: string | null) => void;
  onSidebar: () => void;
  onGuard: (guard: ((next: () => void) => void) | null) => void;
};
export default function LibraryWorkspace({
  userId,
  busy,
  initialKind,
  onClose,
  onCreate,
  onSource,
  onProject,
  onAttach,
  canImage,
  page,
}: {
  userId: string;
  busy: boolean;
  initialKind: Kind;
  onClose: () => void;
  onCreate: (mode: CreationMode) => void;
  onSource: (value: LibrarySource) => void;
  onProject: (id: string) => void;
  onAttach: (value: Attachment) => void;
  canImage: boolean;
  page?: LibraryPageOptions;
}) {
  const state = useLibrary(
    userId,
    initialKind,
    page
      ? {
          filters: page.location.filters,
          onFilters: (filters) =>
            page.onLocation({ ...readLibraryLocation(new URL(location.href)), filters }),
        }
      : undefined,
  );
  const [localSelected, setSelected] = useState<string | null>(null);
  const [detailEpoch, setDetailEpoch] = useState(0);
  const selected = page ? page.location.fileId : localSelected;
  const select = page ? page.onFile : setSelected;
  const nav = useLibraryNavigation(onClose);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!page?.active) return;
    page.onGuard(nav.navigate);
    return () => page.onGuard(null);
  }, [page?.active, page?.onGuard, nav.navigate]);
  const discardActions = (
    <div className="library-detail-actions">
      <button
        className="danger-button"
        autoFocus
        onClick={() => {
          const next = nav.discard;
          nav.setDiscard(null);
          nav.setDirty(false);
          setDetailEpoch((n) => n + 1);
          next?.();
        }}
      >
        Discard changes
      </button>
      <button
        className="secondary-button"
        onClick={() => {
          nav.setDiscard(null);
          requestAnimationFrame(() =>
            document.querySelector<HTMLInputElement>('.library-properties input')?.focus(),
          );
        }}
      >
        Keep editing
      </button>
    </div>
  );
  const body = (
    <ThumbnailCacheProvider>
      {nav.discard &&
        (page ? (
          <Modal title="Discard the unsaved filename?" onClose={() => nav.setDiscard(null)}>
            <p className="library-discard-copy">Your filename changes have not been saved.</p>
            {discardActions}
          </Modal>
        ) : (
          <section className="library-discard" role="alert">
            <h3>Discard the unsaved filename?</h3>
            {discardActions}
          </section>
        ))}
      <div
        className={`library-workspace ${page ? 'library-page-workspace' : ''}`}
        inert={!!nav.discard}
      >
        <div className="library-collection-scroll" hidden={!!selected} ref={list}>
          <LibraryPanel
            state={state}
            userId={userId}
            busy={busy || nav.working}
            onOpen={(id) => nav.navigate(() => select(id))}
            onCreate={onCreate}
            canImage={canImage}
            onWorking={nav.setWorking}
            page={!!page}
            section={page?.location.section}
            onSection={
              page
                ? (section, filters) =>
                    page.onLocation({
                      ...readLibraryLocation(new URL(location.href)),
                      section,
                      filters,
                    })
                : undefined
            }
            layout={page?.location.view}
            onLayout={
              page
                ? (view) =>
                    page.onLocation({ ...readLibraryLocation(new URL(location.href)), view })
                : undefined
            }
          />
        </div>
        {selected && (
          <div className="library-detail-scroll">
            <FileDetail
              key={`${selected}:${detailEpoch}`}
              id={selected}
              userId={userId}
              busy={busy}
              page={!!page}
              onBack={() => select(null)}
              onSource={onSource}
              onProject={onProject}
              onAttach={onAttach}
              onWorking={nav.setWorking}
              onDirty={nav.setDirty}
              onNavigate={nav.navigate}
            />
          </div>
        )}
      </div>
    </ThumbnailCacheProvider>
  );
  if (page)
    return (
      <section className="library-page" aria-label="File library">
        <header className="library-page-navigation">
          <button
            type="button"
            className="icon-button sidebar-open-button"
            aria-label="Open sidebar"
            onClick={page.onSidebar}
          >
            <PanelLeftOpen size={19} />
          </button>
          <button
            type="button"
            className="library-return-chat"
            onClick={nav.close}
            disabled={nav.working}
          >
            <ArrowLeft size={15} />
            Back to chat
          </button>
        </header>
        {body}
      </section>
    );
  return (
    <Modal wide className="library-modal library-picker" title="Choose a file" onClose={nav.close}>
      {body}
    </Modal>
  );
}
