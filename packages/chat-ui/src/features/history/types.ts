export type HistoryAction = 'archive' | 'restore' | 'delete';
export type HistoryScope = 'selected' | 'active' | 'archived' | 'all';
export interface HistoryInput {
  action: HistoryAction;
  scope: HistoryScope;
  ids?: string[];
  confirmation?: string;
}
export interface HistoryChange extends HistoryInput {
  userId: string;
  affected: number;
}
