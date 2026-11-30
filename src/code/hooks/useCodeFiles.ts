import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { EditorTab, FileEntry } from '../types';

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeFiles(onError: (value: string) => void) {
  const [root, setRoot] = useState('');
  const [directory, setDirectory] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTab, setActiveTab] = useState('');
  const [content, setContent] = useState('');

  const refreshEntries = useCallback(
    (path: string) => {
      void invoke<FileEntry[]>('code_list_files', { path })
        .then(setEntries)
        .catch((error: unknown) => onError(message(error)));
    },
    [onError],
  );

  useEffect(() => {
    void invoke<string | null>('code_root')
      .then((value) => {
        setRoot(value ?? '');
        if (value) refreshEntries('');
      })
      .catch((error: unknown) => onError(message(error)));
  }, [onError, refreshEntries]);

  async function openFolder() {
    try {
      const folder = await invoke<string>('code_open_folder');
      setRoot(folder);
      setDirectory('');
      setTabs([]);
      setActiveTab('');
      setContent('');
      refreshEntries('');
      onError('');
    } catch (error) {
      onError(message(error));
    }
  }

  function navigate(path: string) {
    setDirectory(path);
    refreshEntries(path);
  }

  useEffect(() => {
    if (!activeTab) {
      setContent('');
      return;
    }
    void invoke<string>('code_read_file', { path: activeTab, startLine: 1, lineCount: 400 })
      .then((value) => {
        setContent(value);
        onError('');
      })
      .catch((error: unknown) => onError(message(error)));
  }, [activeTab, onError]);

  function openFile(path: string) {
    const label = path.split('/').pop() || path;
    setTabs((current) =>
      current.some((tab) => tab.path === path) ? current : [...current, { path, label }],
    );
    setActiveTab(path);
  }

  function closeTab(path: string) {
    const remaining = tabs.filter((tab) => tab.path !== path);
    setTabs(remaining);
    if (path === activeTab) setActiveTab(remaining[remaining.length - 1]?.path ?? '');
  }

  return {
    root,
    directory,
    entries,
    filter,
    setFilter,
    tabs,
    activeTab,
    content,
    openFolder,
    navigate,
    refreshEntries,
    openFile,
    closeTab,
  };
}
