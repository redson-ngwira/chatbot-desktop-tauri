import { useEffect, useState } from 'react';

export type Panel = 'files' | 'search' | 'review' | 'checks' | 'terminal' | 'browser';
export type WorkspaceView = 'tasks' | 'conversation' | 'inspector';

export const MIN_INSPECTOR = 320;
export const MAX_INSPECTOR = 760;
const DEFAULT_INSPECTOR = 460;

function storageKey(profile: string) {
  return `redchats:code-layout:v1:${profile}`;
}

function read(profile: string) {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(profile)) ?? 'null');
    return {
      width: typeof value?.width === 'number' ? bound(value.width) : DEFAULT_INSPECTOR,
      inspector: value?.inspector !== false,
      tasks: value?.tasks !== false,
    };
  } catch {
    return { width: DEFAULT_INSPECTOR, inspector: true, tasks: true };
  }
}

function bound(width: number) {
  return Math.max(MIN_INSPECTOR, Math.min(MAX_INSPECTOR, Math.round(width)));
}

export function useWorkspaceLayout(profile: string) {
  const [record, setRecord] = useState(() => ({ profile, ...read(profile) }));
  const [view, setView] = useState<WorkspaceView>('conversation');
  const active = record.profile === profile ? record : { profile, ...read(profile) };
  useEffect(() => {
    if (!profile || record.profile !== profile) return;
    try {
      localStorage.setItem(storageKey(profile), JSON.stringify(record));
    } catch {
      // Pane controls still work when the webview cannot save preferences.
    }
  }, [profile, record]);

  function show(next: WorkspaceView) {
    setView(next);
    if (next === 'inspector') setRecord((item) => ({ ...(item.profile === profile ? item : active), inspector: true }));
    if (next === 'tasks') setRecord((item) => ({ ...(item.profile === profile ? item : active), tasks: true }));
  }

  return {
    view, show,
    ...active,
    resize: (width: number) => setRecord({ ...active, width: bound(width) }),
    toggleInspector: () => setRecord({ ...active, inspector: !active.inspector }),
    toggleTasks: () => setRecord({ ...active, tasks: !active.tasks }),
  };
}
