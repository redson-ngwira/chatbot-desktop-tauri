// Paste classification (C-18/C-19; pure). File bytes are never
// handled here: delegation goes to the multimodal ClipboardIntake
// host seam (ComposeBox calls its onPasteFiles prop). While busy,
// file paste refuses with this spoken message and the clipboard is
// left untouched (content recoverable by re-pasting); text paste
// while busy still buffers into the draft.
import { makePastePlaceholder } from './MentionToken.ts';

export const LARGE_PASTE_THRESHOLD_CHARS = 4_000;

/** Spoken busy refusal for pasted files (C-19). */
export const BUSY_FILE_PASTE_MESSAGE =
  'Wait for the current response to finish before pasting files — ' +
  'your clipboard is untouched, so you can paste again when it ends.';

export interface PasteFileLike {
  name: string; mime: string; sizeBytes?: number;
}

export type PasteAction =
  | { kind: 'insert-text'; text: string }
  | { kind: 'insert-placeholder'; placeholder: string; expansionText: string }
  | { kind: 'delegate-files'; files: PasteFileLike[] }
  | { kind: 'refuse-files-busy'; files: PasteFileLike[]; message: string }
  | { kind: 'mixed'; textAction: PasteAction; fileAction: PasteAction }
  | { kind: 'noop' };

function hashId(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) {
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return `paste-${h.toString(36)}-${text.length}`;
}

/**
 * Classify one paste gesture. `makePlaceholderId` is injectable for
 * tests; the default is a pure content hash (same text re-pasted
 * reuses the same placeholder id and expansion).
 */
export function classifyPaste(input: {
  text?: string;
  files?: readonly PasteFileLike[];
  busy: boolean;
  makePlaceholderId?: (text: string) => string;
}): PasteAction {
  const text = input.text ?? '';
  const files = [...(input.files ?? [])];
  const hasText = text !== '';
  if (!hasText && files.length === 0) return { kind: 'noop' };

  const textAction: PasteAction = !hasText
    ? { kind: 'noop' }
    : text.length > LARGE_PASTE_THRESHOLD_CHARS
      ? {
          kind: 'insert-placeholder',
          placeholder: makePastePlaceholder(
            (input.makePlaceholderId ?? hashId)(text)),
          expansionText: text,
        }
      : { kind: 'insert-text', text };

  const fileAction: PasteAction = files.length === 0
    ? { kind: 'noop' }
    : input.busy
      ? { kind: 'refuse-files-busy', files, message: BUSY_FILE_PASTE_MESSAGE }
      : { kind: 'delegate-files', files };

  if (hasText && files.length > 0) {
    return { kind: 'mixed', textAction, fileAction };
  }
  return hasText ? textAction : fileAction;
}

/**
 * Apply one classified paste to a draft (DOM-free seam so the
 * composer stays slim after the budget split). Returns true when
 * the gesture was handled (caller preventDefaults): placeholder
 * inserts and file delegation/refusal are manual; small text is
 * left to the browser default (busy text still buffers, C-19).
 */
export function applyPaste(input: {
  clipboard: { text: string; files: PasteFileLike[] };
  busy: boolean;
  draft: string;
  selectionStart: number;
  selectionEnd: number;
  applyText(text: string, newCaret: number): void;
  onFiles(files: PasteFileLike[]): void;
  onNotice(message: string): void;
  expansions: Map<string, string>;
}): boolean {
  const { text, files } = input.clipboard;
  if (files.length === 0 && text === '') return false;
  const action = classifyPaste({ text, files, busy: input.busy });
  const insert = (t: string): boolean => {
    const start = input.selectionStart;
    input.applyText(
      input.draft.slice(0, start) + t + input.draft.slice(input.selectionEnd),
      start + t.length);
    return true;
  };
  const handle = (a: PasteAction): boolean => {
    switch (a.kind) {
      case 'noop': return false;
      case 'insert-text': return false;
      case 'insert-placeholder': {
        const m = /^\{\{paste:([A-Za-z0-9-]+)\}\}$/.exec(a.placeholder);
        if (m !== null) input.expansions.set(m[1], a.expansionText);
        return insert(a.placeholder);
      }
      case 'delegate-files': input.onFiles(a.files); return true;
      case 'refuse-files-busy': input.onNotice(a.message); return true;
      case 'mixed': return handle(a.textAction) || handle(a.fileAction);
    }
  };
  return handle(action);
}
