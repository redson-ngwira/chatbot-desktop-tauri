import { useEffect, useState } from 'react';
import { codeListFiles } from '../bridge/ports/projects.ts';
import { agentCurrentDir } from '../bridge/ports/preview.ts';
import type { FileEntry } from '../bridge/shapes/project.ts';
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
 * Real project files for the @-mention menu (`agent_current_dir` +
 * `code_list_files`). Returns undefined until loaded (Composer then
 * keeps its demo fixture) and outside Tauri (browser preview).
 */
export function useMentionFiles(): MentionFile[] | undefined {
  const [files, setFiles] = useState<MentionFile[] | undefined>(undefined);
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let live = true;
    void (async (): Promise<void> => {
      try {
        const root = await agentCurrentDir();
        if (!root || !live) return;
        const entries = await codeListFiles({ root });
        if (live) setFiles(flattenMentionFiles(entries ?? []));
      } catch { /* keep undefined: demo fixture remains */ }
    })();
    return () => { live = false; };
  }, []);
  return files;
}
