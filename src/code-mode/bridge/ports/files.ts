// File-change event listener (host watcher, `code:files-changed`):
// the single home of this event name on the bridge side. The host
// watches the current project root, debounces 300 ms, filters
// excluded paths host-side, and emits project-relative paths
// (sorted, deduped, ≤100). Unlisten via the returned function.

import { listen } from '@tauri-apps/api/event';

/** Tauri event name emitted by the host file watcher. */
export const FILES_CHANGED_EVENT = 'code:files-changed';

/** `code:files-changed` payload: project-relative changed paths. */
export interface FilesChanged {
  paths: string[];
}

/**
 * Subscribe to host file-change batches for the current project
 * root. Resolves with an unlisten function; callers own the
 * subscription lifetime (typically the file-tree surface mount).
 */
export async function onFilesChanged(
  callback: (changed: FilesChanged) => void,
): Promise<() => void> {
  const unlisten = await listen<FilesChanged>(FILES_CHANGED_EVENT, (event) => {
    callback(event.payload);
  });
  return () => {
    unlisten();
  };
}
