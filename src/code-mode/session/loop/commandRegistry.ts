// Stable-id slash/user command registry (S2-17; conversation C-31
// consumer renders from here, never a second list). Definitions only:
// dispatch stays with the host through the normal submit pipeline.
// Initial set = the C-31 real actions (compact / continue-current-
// task / open-review-changes) — an entry exists only when its action
// exists. Names are bare (no slash); token = `/${name}`.

export type CommandHandlerKind = 'session' | 'host' | 'ui';

/** Argument shape for commands-with-args (C-31 argument phase). */
export interface CommandArgSchema { required?: boolean; placeholder?: string; description?: string }

export interface CommandDefinitionInput {
  id: string; name: string; description: string; handlerKind: CommandHandlerKind;
  argsSchema?: CommandArgSchema;
  /** Alias accepted at registration; normalised to argsSchema. */
  argumentShape?: CommandArgSchema;
}
export interface CommandDefinition {
  id: string; name: string; token: string; description: string;
  handlerKind: CommandHandlerKind;
  argsSchema?: CommandArgSchema; argumentShape?: CommandArgSchema;
}

const HANDLER_KINDS = new Set(['session', 'host', 'ui']);
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Bare command name for a token/name input (`/Compact` -> `compact`). */
export function normalizeCommandName(nameOrToken: string): string {
  return nameOrToken.trim().replace(/^\//, '').toLowerCase();
}
/** Display token for a definition (`compact` -> `/compact`). */
export function commandToken(command: Pick<CommandDefinition, 'name'>): string {
  return `/${normalizeCommandName(command.name)}`;
}

export type RegisterCommandResult =
  | { ok: true; command: CommandDefinition }
  | { ok: false; reason: string };

export function normalizeCommandDefinition(input: CommandDefinitionInput): RegisterCommandResult {
  if (typeof input?.id !== 'string' || !ID_PATTERN.test(input.id)) {
    return { ok: false, reason: `Invalid command id "${String(input?.id ?? '')}".` };
  }
  const name = typeof input.name === 'string' ? normalizeCommandName(input.name) : '';
  if (!NAME_PATTERN.test(name)) return { ok: false, reason: `Invalid command name "${String(input.name ?? '')}".` };
  if (typeof input.description !== 'string' || input.description.trim() === '') {
    return { ok: false, reason: `Command "${name}" needs a description.` };
  }
  if (!HANDLER_KINDS.has(input.handlerKind)) {
    return { ok: false, reason: `Command "${name}" has unknown handler kind "${String(input.handlerKind)}".` };
  }
  const argsSchema = input.argsSchema ?? input.argumentShape;
  return {
    ok: true,
    command: {
      id: input.id, name, token: `/${name}`, description: input.description.trim(),
      handlerKind: input.handlerKind,
      ...(argsSchema !== undefined ? { argsSchema, argumentShape: argsSchema } : {}),
    },
  };
}

export interface CommandRegistry {
  register(def: CommandDefinitionInput): RegisterCommandResult;
  unregister(id: string): boolean;
  get(id: string): CommandDefinition | undefined;
  getByName(nameOrToken: string): CommandDefinition | undefined;
  getByToken(token: string): CommandDefinition | undefined;
  list(): CommandDefinition[];
  filter(query: string): CommandDefinition[];
  parse(text: string): ParsedCommand;
  readonly size: number;
}

/**
 * Registry with duplicate-id (and duplicate-name) refusal at
 * registration. Registration order is enumeration order; initial-set
 * duplicates keep the first entry.
 */
export function createCommandRegistry(initial: readonly CommandDefinitionInput[] = []): CommandRegistry {
  const byId = new Map<string, CommandDefinition>();
  const byName = new Map<string, CommandDefinition>();
  const registry: CommandRegistry = {
    register(def) {
      const normalized = normalizeCommandDefinition(def);
      if (!normalized.ok) return normalized;
      const { command } = normalized;
      if (byId.has(command.id)) return { ok: false, reason: `Duplicate command id "${command.id}".` };
      if (byName.has(command.name)) return { ok: false, reason: `Duplicate command name "${command.token}".` };
      byId.set(command.id, command); byName.set(command.name, command);
      return { ok: true, command };
    },
    unregister(id) {
      const command = byId.get(id);
      if (command === undefined) return false;
      byId.delete(id); byName.delete(command.name); return true;
    },
    get: (id) => byId.get(id),
    getByName: (nameOrToken) => byName.get(normalizeCommandName(nameOrToken)),
    getByToken: (token) => byName.get(normalizeCommandName(token)),
    list: () => [...byId.values()].map((command) => ({ ...command })),
    filter: (query) => filterCommands([...byId.values()], query),
    parse: (text) => parseCommandText(text, [...byId.values()]),
    get size() { return byId.size; },
  };
  for (const def of initial) registry.register(def);
  return registry;
}

/** C-31 initial real set: an entry only when its action exists. */
export const INITIAL_COMMANDS: readonly CommandDefinitionInput[] = [
  { id: 'compact', name: 'compact', description: 'Summarize earlier conversation and continue in a new task', handlerKind: 'session' },
  { id: 'continue-current-task', name: 'continue-current-task', description: 'Continue the current task', handlerKind: 'ui' },
  { id: 'open-review-changes', name: 'open-review-changes', description: 'Open the review changes view', handlerKind: 'ui' },
];
export const DEFAULT_COMMANDS = INITIAL_COMMANDS;
export function createDefaultCommandRegistry(): CommandRegistry {
  return createCommandRegistry(INITIAL_COMMANDS);
}

/** Case-insensitive filter over name/token/description; '' = all. */
export function filterCommands(commands: readonly CommandDefinition[], query: string): CommandDefinition[] {
  const needle = query.trim().replace(/^\//, '').toLowerCase();
  if (needle === '') return commands.map((command) => ({ ...command }));
  return commands
    .filter((command) => command.name.toLowerCase().includes(needle)
      || command.description.toLowerCase().includes(needle))
    .map((command) => ({ ...command }));
}

// --- First-token parse (C-31 argument phase) ---

export type CommandArgsPhase = 'none' | 'awaiting-args' | 'args';
export type ParsedCommand =
  | { kind: 'plain'; text: string }
  | { kind: 'unknown'; token: string; name: string; text: string }
  | {
      kind: 'command'; command: CommandDefinition; token: string; name: string;
      argsText: string; argsPhase: CommandArgsPhase; requiresArgs: boolean;
    };

/** First-token `/name` of a draft, or null when not slash-first. */
export function commandTokenOf(text: string): string | null {
  const trimmed = text.trimStart();
  if (!trimmed.startsWith('/')) return null;
  const match = /^\/([^\s]+)/.exec(trimmed);
  return match === null ? null : `/${match[1]}`;
}

/**
 * Parse a draft against the registered set. Unregistered slash text is
 * `unknown` (no menu entry, never dispatched as a command); commands-
 * with-args stay in the argument phase until argsText is non-empty.
 */
export function parseCommandText(text: string, commands: readonly CommandDefinition[]): ParsedCommand {
  const trimmed = text.trimStart();
  const match = /^\/([^\s]+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (match === null) return { kind: 'plain', text };
  const name = normalizeCommandName(match[1]);
  const token = `/${name}`;
  const argsText = (match[2] ?? '').trim();
  const command = commands.find((entry) => normalizeCommandName(entry.name) === name);
  if (command === undefined) return { kind: 'unknown', token, name, text };
  const argsPhase: CommandArgsPhase = command.argsSchema === undefined
    ? 'none' : argsText === '' ? 'awaiting-args' : 'args';
  return {
    kind: 'command', command: { ...command }, token, name, argsText, argsPhase,
    requiresArgs: command.argsSchema?.required === true && argsText === '',
  };
}
/** Revalidation alias (C-31): re-parse before replacing the token. */
export const revalidateCommandToken = parseCommandText;
