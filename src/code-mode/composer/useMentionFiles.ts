import { useEffect, useState } from 'react';
import { codeListFiles } from '../bridge/ports/projects.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriEnvironment } from '../app/tauriEnv.ts';
import type { MentionFile } from './MentionMenu.tsx';

/** Flat file entries -> @-mention rows (files only, capped). */
export function flattenMentionFiles(entries: FileEntry[], cap = 300): MentionFile[] {
  const out: MentionFile[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'file') continue;
    const name = entry.path.split('/').pop() ?? entry.path;
    out.push({ id: entry.path, name, path: entry.path });
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * Real project files for the @-mention menu (selected workspace
 * root + `code_list_files`). Inside Tauri this starts at an honest
 * empty list and settles to the real files (or empty on any
 * failure) — the Composer demo fixture must never reach the
 * desktop app. Outside Tauri (browser preview) it stays undefined
 * so Composer keeps its labelled demo fixture there. Reloads when
 * the workspace root changes.
 */
export function useMentionFiles(): MentionFile[] | undefined {
  const [files, setFiles] = useState<MentionFile[] | undefined>(
    () => (isTauriEnvironment() ? [] : undefined),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let live = true;
    void (async (): Promise<void> => {
      try {
        const root = await resolveWorkspaceRoot();
        if (!live) return;
        if (!root) {
          setFiles([]);
          return;
        }
        const entries = await codeListFiles({ root });
        if (live) setFiles(flattenMentionFiles(entries ?? []));
      } catch {
        if (live) setFiles([]);
      }
    })();
    return () => { live = false; };
  }, [workspaceRoot]);
  return files;
}
