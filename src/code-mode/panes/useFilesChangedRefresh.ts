// Files-changed refresh nonce for live panes (FilesPane /
// EditorPane / DiffReviewPane): subscribes to the host
// `code:files-changed` event (`bridge/ports/files.ts`, emitted by
// `agent/turns/emit.rs` after turns that wrote/edited files) and
// hands callers a monotonically increasing reload nonce to feed
// into the projectScope loaders (`useProjectFiles` /
// `useProjectFile` / `useProjectChanges`, which already accept a
// `reloadNonce`). Refresh only: the payload is `{paths}` with no
// root field, so nothing is matched or applied to the paths —
// the loaders re-resolve the active workspace root themselves.
// Outside Tauri (or if listen rejects) no subscription happens
// and panes keep their initial load / fixture rendering.
import { useEffect, useState } from 'react';
import { onFilesChanged, type FilesChanged } from '../bridge/ports/files.ts';
import { isTauriAvailable } from './browserPreview.ts';

/** Subscribe seam (injectable for tests); resolves with unlisten. */
export type FilesChangedSubscribe = (
  callback: (changed: FilesChanged) => void,
) => Promise<() => void>;

/**
 * Subscribe and invoke `onRefresh` once per non-empty batch.
 * The returned unsubscribe stops delivery and delegates to the
 * listener's own unlisten. Rejections from `subscribe` propagate
 * (the React hook below swallows them).
 */
export async function subscribeFilesChangedRefresh(
  onRefresh: () => void,
  subscribe: FilesChangedSubscribe = onFilesChanged,
): Promise<() => void> {
  let active = true;
  const unlisten = await subscribe((changed) => {
    if (active && changed.paths.length > 0) onRefresh();
  });
  return () => {
    active = false;
    unlisten();
  };
}

/**
 * Reload nonce that increments on every host files-changed batch.
 * Pass it to a projectScope hook to re-run its live loader under
 * the active workspace root; unmount unsubscribes (including the
 * still-pending listen, which is dropped as soon as it resolves).
 */
export function useFilesChangedRefresh(
  enabled: boolean = isTauriAvailable(),
  subscribe: FilesChangedSubscribe = onFilesChanged,
): number {
  const [reloadNonce, setReloadNonce] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    subscribeFilesChangedRefresh(() => setReloadNonce((n) => n + 1), subscribe)
      .then((stop) => {
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled, subscribe]);
  return reloadNonce;
}
