// Pure sidebar derivations (unit-tested beside the module).
// Screenshot basis (docs/ui-references/cursor-user/):
// - 23_04_35: repo row "nsx" with the General chat session indented
//   beneath it, and a separate "No Repo" row (Home icon) below.
// - 22_54_54: empty state shows only the "No Repo" row.
import type { SessionItem } from '../app/data.ts';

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

/** Case-insensitive title filter for the sidebar session rows. */
export function filterSessions(sessions: SessionItem[], query: string): SessionItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return sessions;
  return sessions.filter((s) => s.title.toLowerCase().includes(needle));
}
