// Default data-source factory (extracted from tauriDataSource.ts for
// the size budget): Tauri globals -> real invoke/listen; else the
// mock wrapped with ready/dispose (browser preview — no pending
// approval can exist there and the editor handoff is unavailable).
import { createMockDataSource } from './data.ts';
import { isTauriEnvironment } from './tauriEnv.ts';
import { createTauriDataSource, type TauriDataSource } from './tauriDataSource.ts';

export function createDefaultDataSource(): TauriDataSource {
  if (isTauriEnvironment()) return createTauriDataSource({ isTauri: true });
  const mock = createMockDataSource();
  return {
    ...mock,
    isSending: () => false,
    cancel: () => undefined,
    // Preview queue (mock-backed local list; composer labels it preview outside Tauri).
    queueMessage: (id, text) => mock.queueMessage?.(id, text) ?? Promise.resolve(0),
    queuedMessages: (id) => mock.queuedMessages?.(id) ?? [],
    removeQueuedMessage: (id, index) => mock.removeQueuedMessage?.(id, index) ?? false,
    ready: async () => undefined,
    dispose: () => undefined,
    pendingApproval: () => null,
    decideApproval: () => Promise.resolve(),
    workspacePath: () => undefined,
    openInEditor: () => Promise.reject(new Error('Open in editor is only available in the desktop app')),
  };
}

/** Shared lazy default, created once (CodeApp default-prop singleton). */
let sharedDefaultDataSource: TauriDataSource | null = null;
export function createDefaultDataSourceOnce(): TauriDataSource {
  sharedDefaultDataSource ??= createDefaultDataSource();
  return sharedDefaultDataSource;
}
