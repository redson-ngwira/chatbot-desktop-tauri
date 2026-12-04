import { useEffect, useRef } from 'react';
import { ArrowLeft, PanelLeftOpen } from 'lucide-react';
import LibraryHome from '../features/library/LibraryHome';
import FileViewer from '../features/library/FileViewer';
import type { Attachment, CreationMode, Session } from '../shared/types';
import type { LibrarySource } from '../features/library/types';
import type { useWorkspaceRoute } from './navigation/useWorkspaceRoute';

export default function LibraryScreen({
  route,
  session,
  busy,
  dialogOpen,
  onCreate,
  onSource,
  onAttach,
  onLogin,
  onSidebar,
}: {
  route: ReturnType<typeof useWorkspaceRoute>;
  session: Session;
  busy: boolean;
  dialogOpen: boolean;
  onCreate: (mode: CreationMode) => void;
  onSource: (source: LibrarySource) => void;
  onAttach: (file: Attachment, question?: string) => void;
  onProject: (id: string) => void;
  onLogin: () => void;
  onSidebar: () => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const { fileId, filters, section } = route.library;
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [filters.folderId, section]);
  if (!route.visited) return null;
  return (
    <main
      className="library-screen-host"
      hidden={!route.active}
      inert={dialogOpen || !route.active}
    >
      {!session?.user ? (
        <section className="library-signin">
          <h1>Library</h1>
          <p>Sign in to see your files and images.</p>
          <button className="primary-button" onClick={onLogin}>
            Sign in
          </button>
          <button onClick={route.leave}>Back to chat</button>
        </section>
      ) : (
        <>
          <section className="library-page" aria-label="File library" hidden={!!fileId}>
            <header className="library-page-navigation">
              <button
                type="button"
                className="icon-button sidebar-open-button"
                aria-label="Open sidebar"
                onClick={onSidebar}
              >
                <PanelLeftOpen size={19} />
              </button>
              <button type="button" className="library-return-chat" onClick={route.leave}>
                <ArrowLeft size={15} />
                Back to chat
              </button>
            </header>
            <div className="library-collection-scroll" ref={scroll}>
              <LibraryHome
                key={session.user.id}
                userId={session.user.id}
                location={route.library}
                onFilters={(filters) => route.update((current) => ({ ...current, filters }))}
                onBrowse={(section, filters) =>
                  route.update((current) => ({ ...current, section, filters }), false)
                }
                onLayout={(view) => route.update((current) => ({ ...current, view }))}
                onOpen={route.openFile}
                onCreate={onCreate}
                busy={busy}
                canImage={session.capabilities?.imageGeneration === true}
              />
            </div>
          </section>
          {fileId && (
            <FileViewer
              key={fileId}
              id={fileId}
              userId={session.user.id}
              onClose={() => route.openFile(null)}
              onAttach={onAttach}
              onSource={onSource}
              onOpenFile={route.openFile}
            />
          )}
        </>
      )}
    </main>
  );
}
