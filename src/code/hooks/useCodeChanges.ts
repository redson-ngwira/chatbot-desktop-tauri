import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ChangeView } from '../types';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeChanges(onError: (value: string) => void, onChanged: () => void) {
  const [changes, setChanges] = useState<ChangeView[]>([]);

  const refresh = useCallback(() => {
    void invoke<ChangeView[]>('code_changes')
      .then(setChanges)
      .catch((error: unknown) => onError(message(error)));
  }, [onError]);

  useEffect(() => refresh(), [refresh]);

  async function review(id: string, approve: boolean) {
    try {
      await invoke('code_review', { id, approve });
      refresh();
      onChanged();
      onError('');
    } catch (error) {
      onError(message(error));
    }
  }

  async function undo(id: string) {
    try {
      await invoke('code_undo', { id });
      refresh();
      onChanged();
      onError('');
    } catch (error) {
      onError(message(error));
    }
  }

  return { changes, refresh, review, undo };
}
