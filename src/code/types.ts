export interface FileEntry {
  path: string;
  directory: boolean;
  size: number;
}

export interface ChangeView {
  id: string;
  path: string;
  before: string;
  after: string;
  created: boolean;
  applied: boolean;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface Turn {
  role: string;
  content: string;
  calls?: ToolCall[];
  toolId?: string;
  failed?: boolean;
}

export type CodeEvent =
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string };
