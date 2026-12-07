// Element-pick model (V-22, G-03 user override; PLAN F11-T2).
// The landed host seam (RP-U27: `PICKER_SCRIPT` +
// `validate_pick_payload` in src-tauri/src/preview/) is the schema
// authority: {origin, tag, role, text, rect{left,top,width,height}}
// with tag ≤32 chars, role ≤32, text ≤200, rect finite |v| ≤100000,
// width/height ≥ 0, unknown fields denied. This module mirrors that
// validator exactly for the UI half; the host re-validates on
// delivery. Images are out: no screenshot/crop field can validate.
// Spec-conflict note: V-22's earlier {selectorPath, path, pickedAt}
// field set is NOT in the landed host schema (deny_unknown_fields
// would reject it), so the pick carries the host fields only and
// the tray chip derives its label from them.

export interface PickRect { left: number; top: number; width: number; height: number }

export interface PickPayload {
  origin: string;
  tag: string;
  role: string;
  text: string;
  rect: PickRect;
}

export interface ValidatedPick extends PickPayload {
  /** Picker script caps text at 200 chars at source; named, not widened. */
  textCapped: boolean;
}

export type PickValidation =
  | { ok: true; pick: ValidatedPick }
  | { ok: false; reason: string };

export const PICK_MAX_TAG_CHARS = 32;
export const PICK_MAX_ROLE_CHARS = 32;
export const PICK_MAX_TEXT_CHARS = 200;
export const PICK_MAX_RECT_ABS = 100000;

const KNOWN_KEYS = new Set(['origin', 'tag', 'role', 'text', 'rect']);
const RECT_KEYS = new Set(['left', 'top', 'width', 'height']);

function hasControl(text: string, allowTabNewline: boolean): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      if (allowTabNewline && (ch === '\n' || ch === '\t')) continue;
      return true;
    }
  }
  return false;
}

function charLen(text: string): number {
  return [...text].length;
}

/**
 * Mirror of the Rust `validate_pick_payload` order: origin lock
 * first, then tag, role, text, rect. Unknown keys (including any
 * image/screenshot field) are denied, exactly as the host's
 * `deny_unknown_fields` does.
 */
export function validatePickPayload(raw: unknown, lockedOrigin: string): PickValidation {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid pick: not an object' };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (!KNOWN_KEYS.has(key)) return { ok: false, reason: `invalid pick: unknown field "${key}"` };
  }
  if (typeof obj.origin !== 'string' || obj.origin !== lockedOrigin) {
    return { ok: false, reason: 'off-origin pick refused' };
  }
  if (typeof obj.tag !== 'string' || obj.tag === '' ||
      charLen(obj.tag) > PICK_MAX_TAG_CHARS || hasControl(obj.tag, false)) {
    return { ok: false, reason: 'invalid pick: tag is invalid' };
  }
  if (typeof obj.role !== 'string' || charLen(obj.role) > PICK_MAX_ROLE_CHARS ||
      hasControl(obj.role, false)) {
    return { ok: false, reason: 'invalid pick: role is invalid' };
  }
  if (typeof obj.text !== 'string' || charLen(obj.text) > PICK_MAX_TEXT_CHARS ||
      hasControl(obj.text, true)) {
    return { ok: false, reason: 'invalid pick: text is invalid' };
  }
  const rectRaw = obj.rect;
  if (typeof rectRaw !== 'object' || rectRaw === null || Array.isArray(rectRaw)) {
    return { ok: false, reason: 'invalid pick: rect is invalid' };
  }
  const rectObj = rectRaw as Record<string, unknown>;
  for (const key of Object.keys(rectObj)) {
    if (!RECT_KEYS.has(key)) return { ok: false, reason: 'invalid pick: rect is invalid' };
  }
  const rect: PickRect = { left: 0, top: 0, width: 0, height: 0 };
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    const value = rectObj[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > PICK_MAX_RECT_ABS) {
      return { ok: false, reason: 'invalid pick: rect is invalid' };
    }
    rect[key] = value;
  }
  if (rect.width < 0 || rect.height < 0) {
    return { ok: false, reason: 'invalid pick: rect size is negative' };
  }
  return {
    ok: true,
    pick: {
      origin: obj.origin, tag: obj.tag, role: obj.role, text: obj.text, rect,
      textCapped: charLen(obj.text) === PICK_MAX_TEXT_CHARS,
    },
  };
}

export type PickerStateKind = 'idle' | 'armed' | 'picked' | 'escaped';
export type PickerEvent = 'arm' | 'esc' | 'picked' | 'reset';

/** Picker mode machine: Esc exits with nothing inserted (B9). */
export function pickerReducer(state: PickerStateKind, event: PickerEvent): PickerStateKind {
  switch (event) {
    case 'arm': return state === 'armed' ? state : 'armed';
    case 'esc': return state === 'armed' ? 'escaped' : state;
    case 'picked': return state === 'armed' ? 'picked' : state;
    case 'reset': return 'idle';
  }
}

/** Tray chip hand-off (C-53): provenance is user-selected, distinct
 * from the V-11 untrusted page report (`page-derived`). */
export interface PickerTrayChip {
  id: string;
  label: string;
  provenance: 'user-selected';
  detail: string;
  kind: 'element-pick';
}

export function pickToTrayChip(pick: ValidatedPick, id: string): PickerTrayChip {
  const rolePart = pick.role !== '' ? `:${pick.role}` : '';
  const snippet = pick.text.replace(/\s+/g, ' ').trim().slice(0, 80);
  const parts = [
    `rect ${Math.round(pick.rect.width)}×${Math.round(pick.rect.height)}`,
    pick.textCapped ? `text capped at ${PICK_MAX_TEXT_CHARS} chars` : null,
    snippet !== '' ? `"${snippet}"` : null,
  ].filter((p) => p !== null);
  return {
    id,
    label: `${pick.tag}${rolePart}`,
    provenance: 'user-selected',
    detail: `user-selected element • ${parts.join(' • ')}`,
    kind: 'element-pick',
  };
}

/** Bounded text that travels only with the user's next message. */
export function pickMessageText(pick: ValidatedPick): string {
  const rolePart = pick.role !== '' ? ` role=${pick.role}` : '';
  const capped = pick.textCapped ? ` (text capped at ${PICK_MAX_TEXT_CHARS} chars by the picker)` : '';
  return `User-selected element <${pick.tag}${rolePart}> at ${Math.round(pick.rect.left)},${Math.round(pick.rect.top)} (${Math.round(pick.rect.width)}×${Math.round(pick.rect.height)}): "${pick.text}"${capped}`;
}
