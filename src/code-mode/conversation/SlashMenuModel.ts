// Slash-menu pure model (C-31; producer seam session S2-17
// command registry: stable `id`, name, description, argument
// shape, handler kind `session|host|ui`; conversation renders
// `{name, description, argsSchema?}` from the registry only — an
// entry exists only when its action exists, so zero registered
// commands = no menu, never dead entries). `/` as the FIRST token
// opens; typing filters; commands-with-args leave an atomic
// `/name` token and enter an argument phase revalidated before
// any replacement; no-arg commands dispatch through the same
// submit pipeline as typed text (the caller decides that seam).

export interface SlashCommand {
  /** Stable S2-17 id; derived from name when the producer omits it. */
  id: string;
  /** Command name without the leading `/`. */
  name: string;
  description: string;
  /** Present (any shape) = the command takes arguments. */
  argsSchema?: unknown; argumentShape?: unknown;
  handlerKind?: 'session' | 'host' | 'ui' | string;
}

/** Structural registry seam: array, `{commands}`, `{list}` or `list()`. */
export type SlashCommandSeam =
  | readonly { id?: string; name: string; description?: string; argsSchema?: unknown; argumentShape?: unknown; handlerKind?: string }[]
  | { commands: readonly { id?: string; name: string; description?: string; argsSchema?: unknown; argumentShape?: unknown }[] }
  | { list(): readonly { id?: string; name: string; description?: string; argsSchema?: unknown; argumentShape?: unknown }[] }
  | null
  | undefined;

function toCommand(raw: unknown): SlashCommand | null {
  if (raw === null || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.name !== 'string' || rec.name === '' || rec.name.includes('/') ||
      /\s/.test(rec.name)) return null;
  // Landed S2-17 definitions mirror argsSchema into argumentShape;
  // either spelling marks an args-taking command.
  const args = rec.argsSchema ?? rec.argumentShape;
  return {
    id: typeof rec.id === 'string' && rec.id !== '' ? rec.id : rec.name,
    name: rec.name,
    description: typeof rec.description === 'string' ? rec.description : '',
    ...(args !== undefined ? { argsSchema: args } : {}),
    ...(typeof rec.handlerKind === 'string' ? { handlerKind: rec.handlerKind } : {}),
  };
}

/** Normalise the registry seam; duplicate names keep the first. */
export function slashCommandsFromSeam(seam: SlashCommandSeam): SlashCommand[] {
  let list: readonly unknown[] = [];
  if (Array.isArray(seam)) list = seam;
  else if (seam !== null && seam !== undefined && typeof seam === 'object') {
    const rec = seam as Record<string, unknown>;
    if (Array.isArray(rec.commands)) list = rec.commands;
    else if (typeof rec.list === 'function') {
      try { list = (rec.list as () => unknown[])(); } catch { list = []; }
    }
  }
  const out: SlashCommand[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const cmd = toCommand(raw);
    if (cmd === null || seen.has(cmd.name)) continue;
    seen.add(cmd.name);
    out.push(cmd);
  }
  return out;
}

export function filterSlashCommands(
  commands: readonly SlashCommand[], query: string,
): SlashCommand[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...commands];
  return commands.filter((c) =>
    c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
}

export interface SlashRange { start: number; end: number }

export type SlashPhase =
  | { phase: 'closed' }
  | { phase: 'filter'; query: string; range: SlashRange; items: SlashCommand[] }
  | { phase: 'args'; command: SlashCommand; range: SlashRange };

const TOKEN_CHAR = /[A-Za-z0-9._-]/;

/**
 * Phase at the caret for the FIRST token only. `/` mid-text and
 * unregistered names are closed (no menu, never a dead entry).
 * `/name ` (registered, space after) is the argument phase; the
 * token range covers exactly `/name` (the atomic token).
 */
export function slashPhaseAt(
  text: string, caret: number, commands: readonly SlashCommand[],
): SlashPhase {
  if (commands.length === 0 || text[0] !== '/') return { phase: 'closed' };
  const at = Math.max(0, Math.min(caret, text.length));
  let end = 1;
  while (end < text.length && TOKEN_CHAR.test(text[end])) end += 1;
  if (at > end) {
    // Caret is past the token: argument phase iff the token names a
    // registered args-command; anything else is closed.
    const name = text.slice(1, end);
    const cmd = commands.find((c) => c.name === name);
    if (cmd !== undefined && cmd.argsSchema !== undefined && text[end] === ' ') {
      return { phase: 'args', command: cmd, range: { start: 0, end } };
    }
    return { phase: 'closed' };
  }
  const partial = text.slice(1, Math.max(1, at));
  return {
    phase: 'filter', query: partial,
    range: { start: 0, end: at },
    items: filterSlashCommands(commands, partial),
  };
}

/**
 * Replace the first-token range with `/name` (+ one separator space
 * when arguments follow). Revalidation: the range must still be a
 * slash token at 0 in the current text — a stale range (buffer
 * changed under it) refuses instead of clobbering unrelated text.
 */
export function insertSlashCommand(
  text: string, range: SlashRange, command: SlashCommand,
): { text: string; caret: number } | null {
  if (range.start !== 0 || text[0] !== '/' || range.end > text.length) return null;
  const token = `/${command.name}`;
  const suffix = text.slice(range.end).replace(/^\s+/, '');
  const separator = command.argsSchema !== undefined || suffix !== '' ? ' ' : '';
  return {
    text: token + separator + suffix,
    caret: token.length + separator.length,
  };
}

export type SlashSelection =
  | { kind: 'insert-token'; text: string; caret: number }
  | { kind: 'dispatch-no-arg'; command: SlashCommand; text: string };

/** Selection decision: args commands insert the atomic token +
 * argument phase; no-arg commands dispatch as typed `/name` text. */
export function selectSlashCommand(
  text: string, range: SlashRange, command: SlashCommand,
): SlashSelection | null {
  const inserted = insertSlashCommand(text, range, command);
  if (inserted === null) return null;
  if (command.argsSchema !== undefined) {
    return { kind: 'insert-token', text: inserted.text, caret: inserted.caret };
  }
  return { kind: 'dispatch-no-arg', command, text: inserted.text };
}
