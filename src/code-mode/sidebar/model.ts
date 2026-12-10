// Pure sidebar derivations (unit-tested beside the module).
// Screenshot basis (docs/ui-references/cursor-user/):
// - 23_04_35: repo row "nsx" with the General chat session indented
//   beneath it, and a separate "No Repo" row (Home icon) below.
// - 22_54_54: empty state shows only the "No Repo" row.
import type { SessionItem } from '../app/data.ts';
import type { ProjectInfo } from '../bridge/shapes/project.ts';

export interface SidebarModel {
  /** Trimmed folder name, or null when no repository is selected. */
  folderLabel: string | null;
  showRepoRow: boolean;
  /** The No Repo bucket row is always shown (both screenshot states). */
  showNoRepoRow: boolean;
}

export function buildSidebarModel(folderName: string): SidebarModel {
  const folderLabel = folderName.trim() === '' ? null : folderName.trim();
  return {
    folderLabel,
    showRepoRow: folderLabel !== null,
    showNoRepoRow: true,
  };
}

/** Avatar initials from a display name ("tipeze ndalama3" -> "TN"). */
export function userInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

/** Sessions shown in the Pinned section (screenshot 00_42_27). */
export function pinnedSessions(sessions: SessionItem[]): SessionItem[] {
  return sessions.filter((s) => s.pinned === true);
}

/** Sessions shown under their repository (pinned ones live above). */
export function repoSessions(sessions: SessionItem[]): SessionItem[] {
  return sessions.filter((s) => s.pinned !== true);
}

/** Path key for root matching: trimmed, trailing separators removed. */
export function normalizeRepoPath(path: string): string {
  const trimmed = path.trim().replace(/[\\/]+$/, '');
  return trimmed === '' ? path.trim() : trimmed;
}

/** Leaf folder name for a root path (full path when no leaf exists). */
export function repoLeaf(path: string): string {
  const leaf = path.trim().replace(/[\\/]+$/, '').split(/[\\/]/).pop();
  return leaf !== undefined && leaf.trim() !== '' ? leaf : path;
}

export interface RepoGroup {
  /** Folder path (normalised project path, or a session root). */
  path: string;
  /** Display name (project name, or the root's leaf for synthesised rows). */
  name: string;
  sessions: SessionItem[];
  /** True when the row comes from the remembered-projects list. */
  remembered: boolean;
}

export interface SidebarGroups {
  pinned: SessionItem[];
  /** Remembered projects (in list order, even when empty), followed by
   * synthesised rows for session roots with no remembered project. */
  groups: RepoGroup[];
  /** Rootless sessions ("No Repo" bucket: legacy / folderless chats). */
  noRepo: SessionItem[];
}

/**
 * Group sessions by their bound workspace root (Cursor Repository
 * grouping): pinned first (any root), then one section per remembered
 * project holding exactly its sessions, then synthesised sections for
 * roots that are no longer remembered (so nothing hides), then the
 * rootless bucket. Switching the selected workspace only changes
 * which row is highlighted and where NEW sessions file — it never
 * re-buckets existing sessions, which this pure function guarantees
 * by taking no "current root" input.
 */
export function groupSessionsByRepo(
  sessions: SessionItem[],
  projects: ProjectInfo[],
): SidebarGroups {
  const pinned = pinnedSessions(sessions);
  const unpinned = repoSessions(sessions);
  const groups: RepoGroup[] = projects.map((project) => ({
    path: normalizeRepoPath(project.path),
    name: project.name,
    sessions: [],
    remembered: true,
  }));
  const byPath = new Map<string, RepoGroup>(groups.map((g) => [g.path, g]));
  const noRepo: SessionItem[] = [];
  for (const session of unpinned) {
    const root = session.root?.trim();
    if (root === undefined || root === '') {
      noRepo.push(session);
      continue;
    }
    const key = normalizeRepoPath(root);
    let group = byPath.get(key);
    if (group === undefined) {
      group = { path: root, name: repoLeaf(root), sessions: [], remembered: false };
      byPath.set(key, group);
      groups.push(group);
    }
    group.sessions.push(session);
  }
  return { pinned, groups, noRepo };
}

/**
 * Root to select after forgetting a remembered project: unchanged
 * unless the forgotten project was current, in which case the next
 * (most-recent remaining) project wins, or null when none remain.
 */
export function nextRootAfterForget(
  remaining: ProjectInfo[], forgottenPath: string, currentRoot: string | null,
): string | null {
  if (currentRoot === null || currentRoot !== forgottenPath) return currentRoot;
  return remaining[0]?.path ?? null;
}

/** Case-insensitive title filter for the sidebar session rows. */
export function filterSessions(sessions: SessionItem[], query: string): SessionItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return sessions;
  return sessions.filter((s) => s.title.toLowerCase().includes(needle));
}
