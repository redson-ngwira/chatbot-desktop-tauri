export interface FileEntry {
  path: string;
  directory: boolean;
  size: number;
}

export interface ChangeView {
  id: string;
  revision: number;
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
  trace?: { state: 'failed' | 'skipped' | 'interrupted' | 'succeeded'; durationMs?: number };
}

export interface GitFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface GitCommitSnapshot {
  branch: string;
  head: string;
  tree: string;
}

export interface GitSummary {
  branch: string;
  upstream: string;
  additions: number;
  deletions: number;
  files: GitFile[];
  hiddenStagedFiles: number;
  commitSnapshot: GitCommitSnapshot | null;
}

export type ApprovalChoice = 'yes' | 'always' | 'no' | 'skip';

export interface ApprovalRequest {
  call: ToolCall;
  prompt: string;
  detail: string;
  options: string[];
  command?: string;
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
