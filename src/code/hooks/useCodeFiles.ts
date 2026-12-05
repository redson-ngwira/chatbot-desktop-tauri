import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { WorktreeAction } from './useWorktrees';
import type { EditorTab, FileEntry } from '../types';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeFiles(accountId: string, onError: (value: string) => void) {
  const [folder, setFolder] = useState({ owner: '', path: '' });
  const root = folder.owner === accountId ? folder.path : '';
  const [opening, setOpening] = useState(false);
  const listing = useRef(0);
  const [directory, setDirectory] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTab, setActiveTab] = useState('');
  const [selectedLine, setSelectedLine] = useState<number>();

  const refreshEntries = useCallback(
    (path: string) => {
      const generation = ++listing.current;
      void invoke<FileEntry[]>('code_list_files', { path })
        .then((items) => {
          if (listing.current === generation) setEntries(items);
        })
        .catch((error: unknown) => {
          if (listing.current === generation) onError(message(error));
        });
    },
    [onError],
  );

  useEffect(() => {
    listing.current++;
    setEntries([]);
    setTabs([]);
    setDirectory('');
    setActiveTab('');
    setSelectedLine(undefined);
    setFilter('');
    if (!accountId) return;
    let current = true;
    void invoke<string | null>('code_root', { accountId })
      .then((value) => {
        if (!current) return;
        setFolder({ owner: accountId, path: value ?? '' });
        if (value) refreshEntries('');
      })
      .catch((error: unknown) => {
        if (current) onError(message(error));
      });
    return () => {
      current = false;
    };
  }, [accountId, onError, refreshEntries]);

  async function changeFolder(select: () => Promise<string | null>) {
    if (!accountId || opening) return false;
    setOpening(true);
    try {
      const folder = await select();
      if (!folder || folder === root) return false;
      setEntries([]);
      setFilter('');
      setFolder({ owner: accountId, path: folder });
      setDirectory('');
      setTabs([]);
      setActiveTab('');
      setSelectedLine(undefined);
      refreshEntries('');
      onError('');
      return true;
    } catch (error) {
      onError(message(error));
      return false;
    } finally {
      setOpening(false);
    }
  }

  function openFolder() {
    return changeFolder(() => invoke('code_open_folder', { accountId }));
  }

  function reopenProject(id: string) {
    return changeFolder(() => invoke('code_reopen_project', { accountId, id }));
  }

  function switchWorktree(action: WorktreeAction) {
    return changeFolder(() => invoke('code_switch_worktree', {
      scope: { accountId, projectRoot: root },
      action,
    }));
  }

  function navigate(path: string) {
    setDirectory(path);
    setEntries([]);
    setFilter('');
    refreshEntries(path);
  }

  function openFile(path: string, line?: number) {
    const label = path.split('/').pop() || path;
    setTabs((current) =>
      current.some((tab) => tab.path === path) ? current : [...current, { path, label }],
    );
    setActiveTab(path);
    setSelectedLine(line);
  }

  function closeTab(path: string) {
    const remaining = tabs.filter((tab) => tab.path !== path);
    setTabs(remaining);
    if (path === activeTab) {
      setActiveTab(remaining[remaining.length - 1]?.path ?? '');
      setSelectedLine(undefined);
    }
  }

  return {
    root,
    opening,
    directory,
    entries: root ? entries : [],
    filter,
    setFilter,
    tabs: root ? tabs : [],
    activeTab: root ? activeTab : '',
    selectedLine,
    openFolder,
    reopenProject,
    switchWorktree,
    navigate,
    refreshEntries,
    openFile,
    closeTab,
  };
}
