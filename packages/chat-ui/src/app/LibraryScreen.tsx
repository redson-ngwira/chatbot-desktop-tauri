import { lazy, Suspense } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { Attachment, CreationMode, Session } from '../shared/types';
import type { LibrarySource } from '../features/library/types';
import type { useWorkspaceRoute } from './navigation/useWorkspaceRoute';
const LibraryWorkspace = lazy(() => import('../features/library/LibraryWorkspace'));
export default function LibraryScreen({
  route,
  session,
  busy,
  dialogOpen,
  onCreate,
  onSource,
  onAttach,
  onProject,
  onLogin,
  onSidebar,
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
  return (
    <main
      className="library-screen-host"
      hidden={!route.active}
      inert={dialogOpen || !route.active}
    >
      {session?.user ? (
        <Suspense
          fallback={
            <div className="library-screen-loading" role="status">
              <LoaderCircle className="spin" size={22} />
              Opening your library…
            </div>
          }
        >
          <LibraryWorkspace
            key={session.user.id}
            userId={session.user.id}
            busy={busy}
            initialKind={route.library.filters.kind}
            canImage={!!session.capabilities?.imageGeneration}
            onClose={route.leave}
            onCreate={onCreate}
            onSource={onSource}
            onAttach={onAttach}
            onProject={onProject}
            page={{
              active: route.active,
              location: route.library,
              onLocation: route.update,
              onFile: route.openFile,
              onGuard: route.registerGuard,
              onSidebar,
            }}
          />
        </Suspense>
      ) : (
        <section className="library-signin">
          <h1>Library</h1>
          <p>Sign in to see your files and images.</p>
          <button className="primary-button" onClick={onLogin}>
            Sign in
          </button>
          <button onClick={route.leave}>Back to chat</button>
        </section>
      )}
    </main>
  );
}
