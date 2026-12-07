// Pure layout + keymap codecs (ST-01, ST-03, ST-22). No React, no storage
// I/O: preferenceAdapter.ts is the only storage toucher. Frozen layout:
// {width, inspector, tasks} at redchats:code-layout:v1:<profile>, width
// rounded/clamped 320-760 (default 460), flags default visible. Unknown
// stored fields are ignored for derivation, preserved verbatim on write.

export interface LayoutPreference { width: number; inspector: boolean; tasks: boolean }
export type UnknownLayoutFields = Readonly<Record<string, unknown>>;

export const LAYOUT_WIDTH_MIN = 320;
export const LAYOUT_WIDTH_MAX = 760;
export const DEFAULT_LAYOUT_WIDTH = 460;
export const DEFAULT_LAYOUT: LayoutPreference = { width: 460, inspector: true, tasks: true };
export const LAYOUT_KEY_PREFIX = 'redchats:code-layout:v1:';
export const KEYMAP_KEY_PREFIX = 'redchats:code-keymap:v1:';
/** Rejected under D-LOCAL=B (ST-21): never instantiated as a profile. */
export const REJECTED_LOCAL_PROFILE_ID = 'redchats:desktop-local:v1';

/** Live profile = opaque account id from construction props (ST-21). The
 * rejected desktop-local id and empty ids fail closed at this one gate. */
export function assertLiveProfile(profile: string): string {
  if (typeof profile !== 'string' || profile.trim() === '') {
    throw new Error('Code store profile must be a non-empty account id.');
  }
  if (profile === REJECTED_LOCAL_PROFILE_ID) {
    throw new Error('The desktop-local profile is rejected under D-LOCAL=B and is never instantiated.');
  }
  return profile;
}

export function layoutKeyForProfile(profile: string): string {
  return LAYOUT_KEY_PREFIX + assertLiveProfile(profile);
}

export function keymapKeyForProfile(profile: string): string {
  return KEYMAP_KEY_PREFIX + assertLiveProfile(profile);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function clampLayoutWidth(width: number): number {
  return Math.min(LAYOUT_WIDTH_MAX, Math.max(LAYOUT_WIDTH_MIN, Math.round(width)));
}

function flagOrTrue(value: unknown): boolean {
  return typeof value === 'boolean' ? value : true;
}

/** Tolerant total parse (ST-03 table): finite out-of-range width clamps,
 * wrong-typed/non-finite width -> 460, wrong-typed flag -> true (that
 * flag only), valid siblings kept, unknown fields returned verbatim. */
export function parseLayoutRecord(raw: unknown): {
  layout: LayoutPreference;
  unknownFields: Record<string, unknown>;
} {
  if (!isRecord(raw)) return { layout: { ...DEFAULT_LAYOUT }, unknownFields: {} };
  const width = typeof raw.width === 'number' && Number.isFinite(raw.width)
    ? clampLayoutWidth(raw.width) : DEFAULT_LAYOUT_WIDTH;
  const unknownFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key !== 'width' && key !== 'inspector' && key !== 'tasks') unknownFields[key] = value;
  }
  return {
    layout: { width, inspector: flagOrTrue(raw.inspector), tasks: flagOrTrue(raw.tasks) },
    unknownFields,
  };
}

export function normalizeLayout(raw: unknown): LayoutPreference {
  return parseLayoutRecord(raw).layout;
}

/** Bad JSON (and a missing key) read back as all defaults; never throws. */
export function parseLayoutJson(text: string | null | undefined): {
  layout: LayoutPreference;
  unknownFields: Record<string, unknown>;
} {
  if (text === null || text === undefined || text === '') {
    return { layout: { ...DEFAULT_LAYOUT }, unknownFields: {} };
  }
  try { return parseLayoutRecord(JSON.parse(text) as unknown); } catch {
    return { layout: { ...DEFAULT_LAYOUT }, unknownFields: {} };
  }
}

/** Serialize the frozen shape, merging preserved unknowns underneath so
 * they round-trip verbatim (G-43); known fields win any collision. */
export function serializeLayout(layout: LayoutPreference, unknownFields?: UnknownLayoutFields): string {
  return JSON.stringify({ ...unknownFields, ...parseLayoutRecord(layout).layout });
}

/** In-memory patch: well-typed fields apply (width clamped/rounded),
 * wrong-typed fields keep current. Same reference when nothing moves. */
export function normalizeLayoutPatch(current: LayoutPreference, patch: unknown): LayoutPreference {
  if (!isRecord(patch)) return current;
  const width = typeof patch.width === 'number' && Number.isFinite(patch.width)
    ? clampLayoutWidth(patch.width) : current.width;
  const inspector = typeof patch.inspector === 'boolean' ? patch.inspector : current.inspector;
  const tasks = typeof patch.tasks === 'boolean' ? patch.tasks : current.tasks;
  if (width === current.width && inspector === current.inspector && tasks === current.tasks) return current;
  return { width, inspector, tasks };
}

// --- keymapOverrides (ST-22 / keyboard K8): own profile-tagged record;
// frozen layout shape/key untouched. Single-chord K1 syntax; keyboard's
// binding table is the only action-id source, supplied by callers here.

export type KeymapOverrides = Readonly<Record<string, string>>;

export interface KeymapBindingLike { actionId: string; chord: string; context?: string }

export type KeymapDropReason = 'wrong-typed' | 'invalid-chord' | 'reserved-chord' | 'conflict';

export interface DroppedKeymapEntry {
  actionId: string;
  chord: unknown;
  reason: KeymapDropReason;
  conflictingActionId?: string;
}

export interface KeymapValidation {
  overrides: Record<string, string>;
  dropped: DroppedKeymapEntry[];
}

/** Normalized reserved chords (K8): Escape, Ctrl+C, Ctrl+D. */
export const RESERVED_CHORDS: readonly string[] = ['escape', 'ctrl+c', 'ctrl+d'];

const MODIFIER_ORDER = ['ctrl', 'alt', 'shift', 'meta'] as const;
const MODIFIER_ALIASES: Readonly<Record<string, string>> = {
  control: 'ctrl', cmd: 'meta', command: 'meta', super: 'meta', option: 'alt',
};
const KEY_ALIASES: Readonly<Record<string, string>> = { esc: 'escape', return: 'enter', spacebar: 'space' };

function normalizeKeyToken(token: string): string | null {
  const key = KEY_ALIASES[token] ?? token;
  return /^[a-z0-9]+$/.test(key) || key.length === 1 ? key : null;
}

/** Canonicalize one K1 chord (case/alias/order-insensitive). Multi-stroke
 * sequences (whitespace) and malformed chords return null (K8: single). */
export function normalizeChord(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim().toLowerCase();
  if (text === '' || /\s/.test(text)) return null;
  const tokens = text.split('+').map((token) => token.trim());
  if (tokens.some((token) => token === '')) return null;
  const modifiers = new Set<string>();
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const token = tokens[index] as string;
    const modifier = MODIFIER_ALIASES[token] ?? token;
    if (!(MODIFIER_ORDER as readonly string[]).includes(modifier)) return null;
    if (modifiers.has(modifier)) return null;
    modifiers.add(modifier);
  }
  const last = tokens[tokens.length - 1] as string;
  if ((MODIFIER_ORDER as readonly string[]).includes(MODIFIER_ALIASES[last] ?? last)) return null;
  const key = normalizeKeyToken(last);
  if (key === null) return null;
  return [...MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)), key].join('+');
}

/** K8 reserved strokes never bind: any chord whose primary key is Escape
 * (cancel/declared-dismiss rung), plus Ctrl+C and Ctrl+D. */
export function isReservedChord(raw: unknown): boolean {
  const normalized = normalizeChord(raw);
  if (normalized === null) return false;
  if (normalized.split('+').pop() === 'escape') return true;
  return RESERVED_CHORDS.includes(normalized);
}

/** Drop malformed/wrong-typed/reserved/conflicting entries per entry,
 * never throwing (ST-22). Conflict = another action claims the chord in
 * the same caller-supplied context; uncontexted actions share one
 * context, and within the record the first claim wins. */
export function validateKeymapOverrides(
  input: unknown,
  bindings: readonly KeymapBindingLike[] = [],
): KeymapValidation {
  const overrides: Record<string, string> = {};
  const dropped: DroppedKeymapEntry[] = [];
  if (!isRecord(input)) return { overrides, dropped };
  const bindingByAction = new Map<string, { chord: string | null; context?: string }>();
  const claimed = new Map<string, string>();
  for (const binding of bindings) {
    const chord = normalizeChord(binding.chord);
    bindingByAction.set(binding.actionId, { chord, context: binding.context });
    if (chord !== null && !isReservedChord(chord)) {
      const key = `${binding.context ?? ''}\u0000${chord}`;
      if (!claimed.has(key)) claimed.set(key, binding.actionId);
    }
  }
  for (const [actionId, rawChord] of Object.entries(input)) {
    if (actionId.trim() === '') {
      dropped.push({ actionId, chord: rawChord, reason: 'wrong-typed' });
      continue;
    }
    const chord = normalizeChord(rawChord);
    if (chord === null) {
      dropped.push({ actionId, chord: rawChord,
        reason: typeof rawChord === 'string' ? 'invalid-chord' : 'wrong-typed' });
      continue;
    }
    if (isReservedChord(chord)) {
      dropped.push({ actionId, chord: rawChord, reason: 'reserved-chord' });
      continue;
    }
    const key = `${bindingByAction.get(actionId)?.context ?? ''}\u0000${chord}`;
    const conflictingActionId = claimed.get(key);
    if (conflictingActionId !== undefined && conflictingActionId !== actionId) {
      dropped.push({ actionId, chord: rawChord, reason: 'conflict', conflictingActionId });
      continue;
    }
    claimed.set(key, actionId);
    overrides[actionId] = chord;
  }
  return { overrides, dropped };
}

/** Stored shape {overrides: Record<string,string>}; malformed reads as {}. */
export function parseKeymapOverridesJson(
  text: string | null | undefined,
  bindings: readonly KeymapBindingLike[] = [],
): KeymapOverrides {
  if (text === null || text === undefined || text === '') return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isRecord(parsed) || !isRecord(parsed.overrides)) return {};
    return validateKeymapOverrides(parsed.overrides, bindings).overrides;
  } catch { return {}; }
}

export function serializeKeymapOverrides(overrides: unknown): string {
  return JSON.stringify({ overrides: validateKeymapOverrides(overrides).overrides });
}
