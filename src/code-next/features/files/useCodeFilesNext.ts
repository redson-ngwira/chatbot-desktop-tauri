import { useCallback, useEffect, useRef, useState } from 'react';
import {
  listFiles,
  openFolder as bridgeOpenFolder,
  readRoot,
  reopenProject as bridgeReopenProject,
  switchWorktree as bridgeSwitchWorktree,
} from '../../bridge/api';
import type { EditorTab, FileEntry, WorktreeAction } from '../../bridge/types';

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Project folder, file listing and editor-tab state for the Files pane.
 *
 * Mirrors the old `useCodeFiles` returned surface:
 * `{ root, opening, directory, entries, filter, setFilter, tabs, activeTab,
 * selectedLine, openFolder, reopenProject, switchWorktree, navigate,
 * refreshEntries, openFile, closeTab }`.
 *
 * - `directory` is the flat listing directory (`''` = project root);
 *   `navigate(path)` reloads the listing for that directory.
 * - `openFolder` / `reopenProject` / `switchWorktree` all resolve a new
 *   project root through the bridge and reset listing, tabs and line
 *   selection; they resolve `true` when the root actually changed.
 * - While no project is open (`root === ''`, e.g. mid account switch)
 *   `entries`, `tabs` and `activeTab` are reported empty regardless of
 *   the underlying state.
 */
export function useCodeFilesNext(accountId: string, onError: (value: string) => void) {
  const [folder, setFolder] = useState<{ owner: string; path: string }>({ owner: '', path: '' });
  const root = folder.owner === accountId ? folder.path : '';
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const listing = useRef(0);
  const [directory, setDirectory] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTab, setActiveTab] = useState('');
  const [selectedLine, setSelectedLine] = useState<number | undefined>(undefined);

  const refreshEntries = useCallback(
    (path: string) => {
      const generation = ++listing.current;
      void listFiles(path)
        .then((items) => {
          if (listing.current === generation) setEntries(items);
        })
        .catch((error: unknown) => {
          if (listing.current === generation) onError(toMessage(error));
        });
    },
    [onError],
  );

  // Adopt the account's current project (if any) on account change.
  useEffect(() => {
    listing.current += 1;
    setEntries([]);
    setTabs([]);
    setDirectory('');
    setActiveTab('');
    setSelectedLine(undefined);
    setFilter('');
    if (!accountId) return;

    let live = true;
    void readRoot(accountId)
      .then((value) => {
        if (!live) return;
        setFolder({ owner: accountId, path: value ?? '' });
        if (value) refreshEntries('');
      })
      .catch((error: unknown) => {
        if (live) onError(toMessage(error));
      });
    return () => {
      live = false;
    };
  }, [accountId, onError, refreshEntries]);

  const changeFolder = useCallback(
    async (select: () => Promise<string | null>): Promise<boolean> => {
      if (!accountId || openingRef.current) return false;
      openingRef.current = true;
      setOpening(true);
      try {
        const next = await select();
        if (!next || next === root) return false;
        listing.current += 1;
        setEntries([]);
        setFilter('');
        setFolder({ owner: accountId, path: next });
        setDirectory('');
        setTabs([]);
        setActiveTab('');
        setSelectedLine(undefined);
        refreshEntries('');
        onError('');
        return true;
      } catch (error) {
        onError(toMessage(error));
        return false;
      } finally {
        openingRef.current = false;
        setOpening(false);
      }
    },
    [accountId, onError, refreshEntries, root],
  );

  const openFolder = useCallback(
    () => changeFolder(() => bridgeOpenFolder(accountId)),
    [accountId, changeFolder],
  );

  const reopenProject = useCallback(
    (id: string) => changeFolder(() => bridgeReopenProject(accountId, id)),
    [accountId, changeFolder],
  );

  const switchWorktree = useCallback(
    (action: WorktreeAction) =>
      changeFolder(() =>
        bridgeSwitchWorktree({ scope: { accountId, projectRoot: root }, action }),
      ),
    [accountId, changeFolder, root],
  );

  // Adopt a root another hook already switched to in Rust (no bridge call).
  const adoptRoot = useCallback(
    (path: string) => changeFolder(async () => path),
    [changeFolder],
  );

  const navigate = useCallback(
    (path: string) => {
      setDirectory(path);
      setEntries([]);
      setFilter('');
      refreshEntries(path);
    },
    [refreshEntries],
  );

  const openFile = useCallback((path: string, line?: number) => {
    const label = path.split('/').pop() || path;
    setTabs((current) =>
      current.some((tab) => tab.path === path) ? current : [...current, { path, label }],
    );
    setActiveTab(path);
    setSelectedLine(line);
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      const remaining = tabs.filter((tab) => tab.path !== path);
      setTabs(remaining);
      if (path === activeTab) {
        setActiveTab(remaining[remaining.length - 1]?.path ?? '');
        setSelectedLine(undefined);
      }
    },
    [activeTab, tabs],
  );

  return {
    root,
    opening,
    directory,
    entries: root ? entries : [],
    filter,
    setFilter,
    tabs: root ? tabs : [],
    activeTab: root ? activeTab : '',
    selectedLine: root ? selectedLine : undefined,
    openFolder,
    reopenProject,
    switchWorktree,
    adoptRoot,
    navigate,
    refreshEntries,
    openFile,
    closeTab,
  };
}
