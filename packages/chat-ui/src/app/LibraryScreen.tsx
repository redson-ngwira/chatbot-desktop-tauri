import LibraryHome from '../features/library/LibraryHome';
import FileViewer from '../features/library/FileViewer';
import type { Attachment, CreationMode, Session } from '../shared/types';
import type { LibrarySource } from '../features/library/types';
import type { useWorkspaceRoute } from './navigation/useWorkspaceRoute';

export default function LibraryScreen({
  route,
  session,
  dialogOpen,
  onCreate,
  onSource,
  onAttach,
  onLogin,
}: {
  route: ReturnType<typeof useWorkspaceRoute>;
  session: Session;
  busy: boolean;
  dialogOpen: boolean;
  onCreate: (mode: CreationMode) => void;
  onSource: (source: LibrarySource) => void;
  onAttach: (file: Attachment) => void;
  onProject: (id: string) => void;
  onLogin: () => void;
  onSidebar: () => void;
}) {
  if (!route.visited) return null;
  const fileId = route.library.fileId;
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
          <button className="primary-button" onClick={onLogin}>Sign in</button>
          <button onClick={route.leave}>Back to chat</button>
        </section>
      ) : fileId ? (
        <FileViewer
          id={fileId}
          userId={session.user.id}
          onClose={() => route.openFile(null)}
          onAttach={onAttach}
          onSource={onSource}
          onOpenFile={(nextId) => route.openFile(nextId)}
        />
      ) : (
        <LibraryHome
          userId={session.user.id}
          filter={{
            kind: route.library.filters.kind,
            starred: route.library.filters.starred,
            origin: route.library.filters.origin,
            sort: route.library.filters.sort,
            search: route.library.filters.search,
          }}
          onFilter={(filters) =>
            route.update({
              ...route.library,
              filters: {
                ...route.library.filters,
                kind: filters.kind as typeof route.library.filters.kind,
                starred: filters.starred,
                origin: filters.origin as typeof route.library.filters.origin,
                sort: filters.sort as typeof route.library.filters.sort,
                search: filters.search,
              },
            })
          }
          onOpen={(id) => route.openFile(id)}
          onCreate={onCreate}
        />
      )}
    </main>
  );
}
