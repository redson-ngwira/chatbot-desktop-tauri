import { useCallback, useEffect, useState } from 'react';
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

  async function review(id: string, approve: boolean) {
    if (!scope) return;
    try {
      await invoke('code_review', { id, approve });
      onChanged();
      onError('');
    } catch (error) {
      onError(message(error));
    }
  }

  async function undo(id: string) {
    if (!scope) return;
    try {
      await invoke('code_undo', { id });
      onChanged();
      onError('');
    } catch (error) {
      onError(message(error));
    }
  }

  return { changes: result?.scope === scope ? result.changes : [], refresh, review, undo };
}
