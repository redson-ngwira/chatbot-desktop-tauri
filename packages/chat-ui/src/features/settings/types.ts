import type { Session, User } from '../../shared/types';
export type SettingsPage =
  | 'general'
  | 'appearance'
  | 'personalization'
  | 'files'
  | 'security'
  | 'data'
  | 'account'
  | 'archived';
export type Theme = 'light' | 'dark' | 'system';
export interface AccountPreferences {
  theme: Theme;
  textSize: 'small' | 'standard' | 'large';
  sendWithEnter: boolean;
  defaultModel: string;
  responseLanguage: string;
}
export interface PreferencesState {
  preferences: AccountPreferences;
  loading: boolean;
  error: string;
  save: (value: AccountPreferences) => Promise<void>;
  reload: () => void;
}
export interface SettingsProps {
  onOpenLibrary: () => void;
  busy: boolean;
  onOpenConversation: (id: string) => Promise<void>;
  initialPage?: SettingsPage;
  session: Session;
  theme: Theme;
  setTheme: (value: Theme) => void;
  account: PreferencesState;
  onClose: () => void;
  onUser: (user: User) => void;
  onLogin: () => void;
  onDeleted: () => void;
}
export interface AccountSession {
  id: string;
  device: string;
  createdAt: number;
  expiresAt: number;
  current: boolean;
}
