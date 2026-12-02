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
  conflict?: boolean;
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
  { type: 'text'; text: string } | { type: 'done' } | { type: 'error'; message: string };

export interface GitFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface GitSummary {
  branch: string;
  upstream: string;
  additions: number;
  deletions: number;
  files: GitFile[];
}

export type ApprovalChoice = 'yes' | 'always' | 'no' | 'skip';

export interface ApprovalRequest {
  call: ToolCall;
  prompt: string;
  detail: string;
  options: string[];
}

export interface EditorTab {
  path: string;
  label: string;
}

export interface ProjectSource {
  path: string;
  text: string;
  truncated: boolean;
}

export interface ProjectContext {
  directory: string;
  instructions: ProjectSource[];
  files: ProjectSource[];
  notices: string[];
}
