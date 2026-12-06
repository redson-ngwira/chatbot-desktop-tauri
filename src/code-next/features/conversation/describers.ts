/**
 * Tool-call description helpers for conversation steps (code-next).
 *
 * Descriptions, statuses, and format helpers derived from a tool call and
 * its parsed arguments. Split verbatim from `steps.ts`; re-exported there
 * so existing imports from './steps' keep working unchanged.
 */

import type {
  GroupTurnsOptions,
  ToolCallDescription,
  ToolCallLike,
  ToolStepStatus,
  TurnLike,
} from './stepsTypes';

export function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Valid persisted durations are finite and non-negative; anything else is unknown. */
export function validDurationMs(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

export function sumDurations(values: readonly (number | undefined)[]): number | undefined {
  let total: number | undefined;
  for (const value of values) {
    const duration = validDurationMs(value);
    if (duration !== undefined) total = (total ?? 0) + duration;
  }
  return total;
}

/**
 * Collapse whitespace and truncate to one line for a summary / TOC title.
 * Truncation is display-only; callers keep the original text on the step.
 */
export function summarizeText(text: string, maxLength = 120): string {
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 120;
  const collapsed = asText(text).replace(/\s+/g, ' ').trim();
  if (collapsed.length <= limit) return collapsed;
  return `${collapsed.slice(0, limit).trimEnd()}…`;
}

/** Format a millisecond duration the way the old tool rows did (`42 ms`, `1.3s`). */
export function formatDurationMs(durationMs: number | undefined): string | undefined {
  const duration = validDurationMs(durationMs);
  if (duration === undefined) return undefined;
  return duration < 1000 ? `${duration} ms` : `${(duration / 1000).toFixed(1)}s`;
}

/** Pretty-print tool arguments JSON; fall back to the raw (possibly shortened) source. */
export function formatToolArguments(source: string): string {
  const raw = asText(source);
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function parseToolArguments(source: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(asText(source));
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Saved transcripts may contain shortened tool arguments.
  }
  return {};
}

/** Describe a tool call for its row label, from its name and parsed arguments. */
export function describeToolCall(call: ToolCallLike): ToolCallDescription {
  const args = parseToolArguments(call.arguments);
  const path = typeof args.path === 'string' ? args.path : undefined;
  const file = path || 'project files';
  switch (call.name) {
    case 'list_files':
      return { kind: 'read', label: `List ${file}`, path };
    case 'read_file':
      return { kind: 'read', label: `Read ${file}`, path };
    case 'search_files':
      return {
        kind: 'read',
        label: `Search ${file}`,
        path,
        summary: typeof args.query === 'string' ? args.query : undefined,
      };
    case 'create_directory':
      return { kind: 'edit', label: `Create folder ${file}` };
    case 'write_file':
      return { kind: 'edit', label: `Propose ${file}`, path };
    case 'edit_file':
      return { kind: 'edit', label: `Edit ${file}`, path };
    case 'run_command':
    case 'run_project_check':
    case 'run_project_command': {
      const command = args.check || args.program;
      const tokens = Array.isArray(args.args)
        ? args.args.filter((token): token is string => typeof token === 'string')
        : [];
      return {
        kind: 'command',
        label: typeof command === 'string' ? `Run ${command}` : 'Run project command',
        scope: typeof args.directory === 'string' ? args.directory || 'Project root' : undefined,
        summary: tokens.length
          ? tokens.map((token) => (/\s/.test(token) ? JSON.stringify(token) : token)).join(' ')
          : undefined,
      };
    }
    default:
      return { kind: 'other', label: call.name.replace(/_/g, ' ') };
  }
}

/**
 * Resolve one call's status from its paired result (if any).
 * Mirrors the old `actionState`: saved trace state first, then the `failed`
 * flag, then live / approval / queued for calls with no result yet.
 */
export function resolveToolStatus(
  call: ToolCallLike,
  result: TurnLike | undefined,
  options: GroupTurnsOptions = {},
): ToolStepStatus {
  const saved = result?.trace?.state;
  if (saved === 'interrupted' || saved === 'skipped' || saved === 'failed' || saved === 'succeeded') {
    return saved;
  }
  if (result) return result.failed ? 'failed' : 'succeeded';
  if (options.live && call.id === options.live.callId) return options.live.state;
  if (options.restoredCallId !== undefined && call.id === options.restoredCallId) return 'approval';
  return 'queued';
}
