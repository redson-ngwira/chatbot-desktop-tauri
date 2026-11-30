import {
  SlidersHorizontal,
  Palette,
  BookOpen,
  FolderOpen,
  ShieldCheck,
  Database,
  Archive,
  UserRound,
} from 'lucide-react';
export const settingsPages = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'personalization', label: 'Personalization', icon: BookOpen },
  { id: 'files', label: 'Your files', icon: FolderOpen },
  { id: 'security', label: 'Security', icon: ShieldCheck },
  { id: 'archived', label: 'Archived chats', icon: Archive },
  { id: 'data', label: 'Data controls', icon: Database },
  { id: 'account', label: 'Account', icon: UserRound },
] as const;
import type { SettingsPage } from '../types';
export type { SettingsPage } from '../types';
export function settingsPage(value: string | null): SettingsPage {
  return settingsPages.some((page) => page.id === value) ? (value as SettingsPage) : 'general';
}
export default function SettingsNavigation({
  page,
  onPage,
  query,
  signedIn,
}: {
  page: SettingsPage;
  onPage: (value: SettingsPage) => void;
  query: string;
  signedIn: boolean;
}) {
  const visible = settingsPages.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <nav className="settings-navigation" aria-label="Settings pages">
      {visible.map(({ id, label, icon: Icon }) => (
        <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => onPage(id)}>
          <Icon size={18} strokeWidth={1.7} />
          <span>{label}</span>
          {!signedIn && !['general', 'appearance'].includes(id) && (
            <span className="settings-signin-hint">Sign in</span>
          )}
        </button>
      ))}
      {!visible.length && <p className="settings-no-results">No matching settings.</p>}
    </nav>
  );
}
