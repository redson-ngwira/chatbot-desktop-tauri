// Pure staging-editor logic (F-06/F-07/F-16/F-22 files side). No
// React/DOM: buffer derivation, dirty + 64 KiB limit guards, the
// close confirm decision, conflict derivation, and the
// selection-to-composer scope text. The bridge/host owns the fence;
// this model only refuses honestly before any stage call.

/** Editor limit PIN (P0): staged/loaded editor text ≤ 64 KiB. */
export const EDITOR_MAX_BYTES = 64 * 1024;

const encoder = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return encoder.encode(text).length;
}

export interface EditorDerivation {
  dirty: boolean;
  bytes: number;
  overLimit: boolean;
  limitBytes: number;
}

/** Dirty = buffer differs from baseline; over-limit is named, never clipped. */
export function deriveEditorState(baseline: string, text: string): EditorDerivation {
  const bytes = utf8ByteLength(text);
  return {
    dirty: text !== baseline,
    bytes,
    overLimit: bytes > EDITOR_MAX_BYTES,
    limitBytes: EDITOR_MAX_BYTES,
  };
}

export type StageRefusal =
  | { allowed: true }
  | { allowed: false; reason: 'no-changes' | 'over-limit'; message: string };

/** Stage gate (F-06/B4): dirty check first; past the limit refuses whole. */
export function decideStage(baseline: string, text: string): StageRefusal {
  const derived = deriveEditorState(baseline, text);
  if (derived.overLimit) {
    return {
      allowed: false,
      reason: 'over-limit',
      message: `Staging refused: this edit is ${derived.bytes} bytes; the editor limit is ${derived.limitBytes} bytes (64 KiB). No partial stage occurs.`,
    };
  }
  if (!derived.dirty) {
    return { allowed: false, reason: 'no-changes', message: 'Nothing to stage: the buffer matches the file.' };
  }
  return { allowed: true };
}

export type CloseGuardDecision =
  | { action: 'allow-close' }
  | { action: 'confirm-preserve'; message: string };

/** Dirty-close / tab-switch guard (F-06): confirm or preserve, never discard. */
export function decideCloseGuard(dirty: boolean): CloseGuardDecision {
  if (!dirty) return { action: 'allow-close' };
  return {
    action: 'confirm-preserve',
    message: 'Unsaved changes are not staged. Keep editing, or discard this tab explicitly.',
  };
}

/**
 * Conflict derivation (F-07): the staged proposal's `before` no
 * longer matching disk is a conflict. Resolution routes through
 * review Discard/Forget; the editor reloads disk text only on the
 * explicit reload action — never a recomputed diff.
 */
export interface ConflictInfo {
  /** Journalled `before` the proposal was staged against (null = create). */
  stagedBefore: string | null;
  /** Current disk text observed on reopen. */
  diskText: string;
}

export function deriveConflict(
  stagedBefore: string | null,
  diskText: string,
): ConflictInfo | null {
  if (stagedBefore === null) return null;
  return stagedBefore === diskText ? null : { stagedBefore, diskText };
}

export interface StagedBuffer {
  text: string;
  baseline: string;
  stagedText: string | null;
}

/** After a successful stage the staged text is the editor baseline (F-16). */
export function applyStageSuccess(buffer: StagedBuffer, staged: string): StagedBuffer {
  return { text: staged, baseline: staged, stagedText: staged };
}

/** Line/column (1-based) for a caret offset — go-to-line + selection scopes. */
export function lineColAt(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const head = text.slice(0, clamped);
  const lines = head.split('\n');
  return { line: lines.length, column: (lines[lines.length - 1] ?? '').length + 1 };
}

/**
 * Selection-to-composer scope (F-22 files side): precise path +
 * line range + selected text. The chord id is keyboard-owned; the
 * gesture and focus-return live in DocumentEditor.
 */
export function selectionScopeText(
  path: string,
  text: string,
  start: number,
  end: number,
): { path: string; startLine: number; endLine: number; text: string; scopeText: string } | null {
  const lo = Math.max(0, Math.min(start, end, text.length));
  const hi = Math.max(lo, Math.min(Math.max(start, end), text.length));
  if (hi <= lo) return null;
  const selected = text.slice(lo, hi);
  const startLine = lineColAt(text, lo).line;
  const endLine = lineColAt(text, hi - 1).line;
  return {
    path,
    startLine,
    endLine,
    text: selected,
    scopeText: `@${path}#L${startLine}-L${endLine}\n${selected}`,
  };
}
