import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface SavedProject {
  id: string;
  name: string;
  path: string;
}

export function useSavedProjects(accountId: string, root: string) {
  const [saved, setSaved] = useState<{ accountId: string; projects: SavedProject[]; error?: string }>();
  useEffect(() => {
    if (!accountId) return;
    let current = true;
    void invoke<SavedProject[]>('code_projects', { accountId })
      .then((projects) => { if (current) setSaved({ accountId, projects }); })
      .catch(() => { if (current) setSaved({ accountId, projects: [], error: 'Saved projects are unavailable.' }); });
    return () => { current = false; };
  }, [accountId, root]);
  return saved?.accountId === accountId ? saved : undefined;
}
