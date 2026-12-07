// Tool describers (PLAN F6-T1 pure describers; split from steps.ts
// for the file-size budget): verb+object summaries, tolerant
// argument parsing, result parsing. Presentation derivations only;
// unknown tools are labelled, never coerced (G-62).

const READ_TOOLS = new Set([
  'list_files', 'read_file', 'read_document', 'find_paths',
  'search_files', 'project_matches', 'git_status', 'project_context',
]);
const EDIT_TOOLS = new Set(['stage_document']);
const CHECK_TOOLS = new Set(['run_project_command']);
export const SEARCH_PROGRAMS = new Set(['grep', 'rg', 'find', 'ls', 'ag', 'ack']);

export function toolKindOf(name: string): 'read' | 'edit' | 'check' | 'unknown' {
  if (READ_TOOLS.has(name)) return 'read';
  if (EDIT_TOOLS.has(name)) return 'edit';
  if (CHECK_TOOLS.has(name)) return 'check';
  return 'unknown';
}

/** Tolerant JSON-object parse; null on any malformed input, never throws. */
export function parseArgsObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && !Array.isArray(v)
      ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

function strField(args: Record<string, unknown> | null, key: string): string | undefined {
  const v = args?.[key];
  return typeof v === 'string' && v !== '' ? v : undefined;
}

export function relativePath(path: string, root?: string): string {
  if (root === undefined || root === '') return path;
  const clean = root.replace(/\/+$/, '');
  if (path === clean) return '.';
  return path.startsWith(`${clean}/`) ? path.slice(clean.length + 1) : path;
}

/** Verb+object first-line summary (C-03); args JSON is tolerated. */
export function describeToolCall(
  name: string, argsText: string, root?: string,
): { summary: string; path?: string; args: Record<string, unknown> | null } {
  const args = parseArgsObject(argsText);
  const path = strField(args, 'path');
  const rel = path !== undefined ? relativePath(path, root) : undefined;
  const query = strField(args, 'query');
  let summary: string;
  switch (name) {
    case 'read_file': case 'read_document':
      summary = `Read ${rel ?? 'a file'}`; break;
    case 'list_files': summary = `List ${rel ?? 'the project'}`; break;
    case 'find_paths': summary = `Find paths matching “${query ?? ''}”`; break;
    case 'search_files': case 'project_matches':
      summary = `Search for “${query ?? ''}”`; break;
    case 'git_status': summary = 'Git status'; break;
    case 'project_context': summary = 'Project context'; break;
    case 'stage_document': summary = `Stage an edit to ${rel ?? 'a file'}`; break;
    case 'run_project_command': {
      const program = strField(args, 'program') ?? 'a command';
      const argv = Array.isArray(args?.args)
        ? (args.args as unknown[]).filter((a): a is string => typeof a === 'string') : [];
      summary = `Run ${program}${argv.length > 0 ? ` ${argv.join(' ')}` : ''}`; break;
    }
    default: summary = `${name} (unknown tool)`;
  }
  return rel !== undefined ? { summary, path: rel, args } : { summary, args };
}

export function formatDuration(ms: number | undefined): string | undefined {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return undefined;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}


export interface ParsedResult {
  exitCode?: number | null; program?: string;
  stdout?: string; stderr?: string;
}
export function parseResultContent(content: string): ParsedResult {
  const obj = parseArgsObject(content);
  if (obj === null) return {};
  const exitCode = typeof obj.exitCode === 'number' ? obj.exitCode : undefined;
  const program = typeof obj.program === 'string' ? obj.program : undefined;
  const stdout = typeof obj.stdoutPreview === 'string' ? obj.stdoutPreview : undefined;
  const stderr = typeof obj.stderrPreview === 'string' ? obj.stderrPreview : undefined;
  return {
    ...(exitCode !== undefined ? { exitCode } : {}),
    ...(program !== undefined ? { program } : {}),
    ...(stdout !== undefined ? { stdout } : {}),
    ...(stderr !== undefined ? { stderr } : {}),
  };
}

export function firstStringField(obj: Record<string, unknown> | null, keys: string[]): string | undefined {
  if (obj === null) return undefined;
  for (const k of keys) if (typeof obj[k] === 'string' && obj[k] !== '') return obj[k] as string;
  return undefined;
}

