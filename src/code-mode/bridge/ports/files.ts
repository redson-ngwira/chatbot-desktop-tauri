// File-change event listener (`code:files-changed`): the single
// home of this event name on the bridge side. The host emits it
// after a settled agent turn that wrote/edited files
// (`agent/turns/emit.rs`): payload `{paths}` carrying the tool
// targets of done `Wrote`/`Edited` messages. No root field rides
// the payload; consumers refresh through loaders that re-resolve
// the active workspace root. Unlisten via the returned function.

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
