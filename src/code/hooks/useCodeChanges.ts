import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ChangeView } from '../types';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeChanges(
  scope: string,
  onError: (value: string) => void,
  onChanged: () => void,
) {
  const [result, setResult] = useState<{ scope: string; changes: ChangeView[] }>();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void invoke<ChangeView[]>('code_changes')
      .then((changes) => {
        if (current) setResult({ scope, changes });
      })
      .catch((error: unknown) => {
        if (current) onError(message(error));
      });
    return () => {
      current = false;
    };
  }, [scope, revision, onError]);

  async function mutate(command: string, args: Record<string, string | boolean | number>) {
    if (!scope || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await invoke(command, args);
      onChanged();
      onError('');
    } catch (error) {
      onError(message(error));
      refresh();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return {
    changes: result?.scope === scope ? result.changes : [],
    busy,
    refresh,
    review: (id: string, revision: number, approve: boolean) => void mutate('code_review', { id, revision, approve }),
    undo: (id: string) => void mutate('code_undo', { id }),
    forget: (id: string) => void mutate('code_forget_edit', { id }),
  };
}
