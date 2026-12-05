import { CodeStoreProvider, useLayoutState, usePanel, useShellView } from './state/store';
import CodeShell from './shell/CodeShell';
import WorkspaceToolbar from './shell/WorkspaceToolbar';
import InspectorTabs from './shell/InspectorTabs';
import ActivityRail from './features/tasks/ActivityRail';
import Timeline from './features/conversation/Timeline';
import './styles/index.css';
import './shell-bridge.css';

/**
 * New from-scratch Code workspace (rewrite). P1 integration slice: shell +
 * state + rail + timeline mounted with empty data; feature wiring (bridge
 * session/files/review hooks) lands in P2+ slices. Not the default surface
 * yet — HostApp selects it only when localStorage redchats:code-next=1.
 */
function WorkspaceInner({ onChat }: { onChat: () => void }) {
  const layout = useLayoutState();
  const { view, show } = useShellView();
  const { panel, setPanel } = usePanel();

  return (
    <CodeShell
      view={view}
      tasksOpen={layout.tasks}
      inspectorOpen={layout.inspector}
      inspectorWidth={layout.width}
      onInspectorResize={layout.resize}
      toolbar={
        <WorkspaceToolbar
          view={view}
          show={show}
          tasks={layout.tasks}
          inspector={layout.inspector}
          toggleTasks={layout.toggleTasks}
          toggleInspector={layout.toggleInspector}
        />
      }
      rail={
        <ActivityRail
          projects={[]}
          tasks={[]}
          pendingApprovals={[]}
          onReopenProject={() => undefined}
          onOpenTask={() => undefined}
          onNewTask={() => undefined}
          onOpenFolder={() => undefined}
        />
      }
      conversation={
        <Timeline
          steps={[]}
          emptyState={
            <p className="cn-pane-empty" role="status">
              New Code workspace — no task loaded yet. Session wiring lands in the next slice.
              {' '}
              <button type="button" className="cn-btn cn-btn--ghost cn-btn--sm" onClick={onChat}>
                Go to Chat
              </button>
            </p>
          }
        />
      }
      inspector={
        <>
          <InspectorTabs panel={panel} onSelect={setPanel} pendingChanges={0} />
          <div className="cn-pane-body">
            <p className="cn-pane-empty" role="status">
              {panel} panel — wired in a later rewrite slice.
            </p>
          </div>
        </>
      }
    />
  );
}

export default function CodeWorkspaceNext({
  onChat,
  profile,
}: {
  visible?: boolean;
  onChat: () => void;
  profile?: string;
}) {
  return (
    <div className="cn-root" style={{ height: '100%' }}>
      <CodeStoreProvider profile={profile ?? 'default'}>
        <WorkspaceInner onChat={onChat} />
      </CodeStoreProvider>
    </div>
  );
}
