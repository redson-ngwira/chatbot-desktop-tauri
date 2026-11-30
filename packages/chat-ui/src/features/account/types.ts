export type AccountDestination =
  | 'profile'
  | 'general'
  | 'personalization'
  | 'account'
  | 'security'
  | 'archived'
  | 'data'
  | 'help'
  | 'shortcuts'
  | 'report'
  | 'about';
export interface ProfileOverview {
  createdAt: number;
  conversations: number;
  messages: number;
  files: number;
  memories: number;
  activeDays: number;
  currentStreak: number;
  longestStreak: number;
  activity: { date: string; messages: number }[];
}
