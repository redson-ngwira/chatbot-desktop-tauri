/**
 * Staged-change review hook — fresh reimplementation for the rewrite tree.
 *
 * Mirrors the previous tree's `useCodeChanges` signature and returned
 * surface (`changes`, `busy`, `refresh`, `review`, `undo`, `forget`), so
 * the workspace shell can swap hooks at cutover and wire the callbacks
 * straight into `ReviewPaneNext` (`onReview(id, revision, approve)`,
 * `onUndo(id)`, `onForget(id)`). All Tauri access goes through the bridge
 * (`listChanges` / `reviewChange` / `undoChange` / `forgetEdit`); there is
 * no direct `invoke` here.
 *
 * Behaviour preserved from the previous hook:
 * - The list is keyed by `scope`: while a load for a new scope is pending
 *   (or no scope is set) `changes` is `[]` rather than the previous scope's
 *   entries.
 * - Mutations are single-flight: while one is running `busy` is true and
 *   further `review`/`undo`/`forget` calls are dropped.
 * - On success the parent is notified (`onChanged`) and any previous error
 *   is cleared via `onError('')`; on failure the message goes to
 *   `onError(message)` and the list is refreshed so the UI resyncs with
 *   the persisted review journal.
 *
 * One deliberate hardening vs. the previous hook: a successful mutation
 * also refreshes the list itself, so the hook stays correct standalone
 * when `onChanged` does not trigger a refresh. The latest `onError` /
 * `onChanged` callbacks are kept in a ref, so a parent passing fresh
 * closures each render does not retrigger loads.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { forgetEdit, listChanges, reviewChange, undoChange } from '../../bridge/api';
import type { ChangeView } from '../../bridge/types';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeChangesNext(
  scope: string,
  onError: (value: string) => void,
  onChanged: () => void,
) {
  const [result, setResult] = useState<{ scope: string; changes: ChangeView[] }>();
  const [loadRevision, setLoadRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const handlers = useRef({ onError, onChanged });

  useEffect(() => {
    handlers.current = { onError, onChanged };
  });

  const refresh = useCallback(() => setLoadRevision((value) => value + 1), []);

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void listChanges()
      .then((changes) => {
        if (current) setResult({ scope, changes });
      })
      .catch((error: unknown) => {
        if (current) handlers.current.onError(message(error));
      });
    return () => {
      current = false;
    };
  }, [scope, loadRevision]);

  const mutate = useCallback(
    async (run: () => Promise<void>) => {
      if (!scope || inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      try {
        await run();
        handlers.current.onChanged();
        handlers.current.onError('');
        refresh();
      } catch (error) {
        handlers.current.onError(message(error));
        refresh();
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [scope, refresh],
  );

  const review = useCallback(
    (id: string, revision: number, approve: boolean) =>
      void mutate(() => reviewChange({ id, revision, approve })),
    [mutate],
  );
  const undo = useCallback((id: string) => void mutate(() => undoChange(id)), [mutate]);
  const forget = useCallback((id: string) => void mutate(() => forgetEdit(id)), [mutate]);

  return {
    changes: result?.scope === scope ? result.changes : [],
    busy,
    refresh,
    review,
    undo,
    forget,
  };
}
