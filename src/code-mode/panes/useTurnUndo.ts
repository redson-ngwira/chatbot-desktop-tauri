import { useEffect, useState } from 'react';
import { listEditUndoStatus, undoAgentEdit, type EditUndoStatus } from '../bridge/ports/editUndo.ts';
import type { TurnReview } from '../chat/turnChanges.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';

export function useTurnUndo(sessionId: string | undefined, review: TurnReview) {
  const enabled = Boolean(sessionId) && isTauriAvailable();
  const fileRevision = useFilesChangedRefresh(enabled);
  const [revision, setRevision] = useState(0);
  const [statuses, setStatuses] = useState<EditUndoStatus[]>([]);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!enabled || !sessionId || !review.edits.length) return;
    let active = true;
    setStatuses([]);
    const refresh = async () => {
      const ids = review.edits.map((edit) => edit.id);
      const results: EditUndoStatus[] = [];
      for (let start = 0; active && start < ids.length; start += 64) {
        results.push(...await listEditUndoStatus(sessionId, ids.slice(start, start + 64)));
      }
      if (active) setStatuses(results);
    };
    void refresh().catch((failure: unknown) => {
      if (active) setError(String(failure));
    });
    return () => { active = false; };
  }, [enabled, sessionId, review, fileRevision, revision]);

  async function undo(messageId: string) {
    if (!sessionId || pending) return;
    setPending(messageId);
    setError(undefined);
    try {
      await undoAgentEdit(sessionId, messageId);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setRevision((value) => value + 1);
      setPending(undefined);
    }
  }

  return { statuses, pending, error, undo };
}
