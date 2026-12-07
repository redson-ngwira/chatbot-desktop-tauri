// Atomic mention/paste token ranges (C-17/C-18; pure). Ranges are
// half-open [start, end) into the draft string. Edits before a range
// shift it; an edit inside a range destroys that token (the text is
// no longer the token it was); edits after leave it unchanged. Paste
// placeholders expand on submit and their literal text must never
// reach the model (C-18 no-leak rule).

export interface AtomicToken {
  start: number; end: number; text: string;
  kind: 'mention' | 'paste';
  /** Present for paste placeholders: the expansion key. */
  pasteId?: string;
  /** Mention path without the leading `@`. */
  path?: string;
}

const PASTE_RE = /^\{\{paste:([A-Za-z0-9-]+)\}\}/;
const TOKEN_CHARS = /[A-Za-z0-9._\-/]/;

export function makePastePlaceholder(id: string): string {
  return `{{paste:${id}}}`;
}

function isTokenBoundaryBefore(text: string, index: number): boolean {
  return index === 0 || /\s/.test(text[index - 1]);
}

/** All mention + paste-placeholder ranges, in document order. */
export function parseAtomicTokens(text: string): AtomicToken[] {
  const tokens: AtomicToken[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === '{') {
      const m = PASTE_RE.exec(text.slice(i));
      if (m !== null) {
        tokens.push({
          start: i, end: i + m[0].length, text: m[0],
          kind: 'paste', pasteId: m[1],
        });
        i += m[0].length;
        continue;
      }
    }
    if (text[i] === '@' && isTokenBoundaryBefore(text, i)) {
      let j = i + 1;
      while (j < text.length && TOKEN_CHARS.test(text[j])) j += 1;
      if (j > i + 1) {
        tokens.push({
          start: i, end: j, text: text.slice(i, j),
          kind: 'mention', path: text.slice(i + 1, j),
        });
        i = j;
        continue;
      }
    }
    i += 1;
  }
  return tokens;
}

/** The `@` token being typed at the caret, if any (C-16 binding). */
export function activeMentionAt(
  text: string, caret: number,
): { start: number; end: number; query: string } | null {
  const at = Math.max(0, Math.min(caret, text.length));
  let i = at;
  while (i > 0 && TOKEN_CHARS.test(text[i - 1])) i -= 1;
  // i is the first token char position (or caret when query is empty).
  if (i === 0 || text[i - 1] !== '@') return null;
  const start = i - 1;
  if (!isTokenBoundaryBefore(text, start)) return null;
  return { start, end: at, query: text.slice(i, at) };
}

/**
 * Insert (or replace the active caret token with) a mention, followed
 * by exactly one separator space when more text follows. Returns the
 * new value and the caret after the inserted token (+ separator).
 */
export function insertMentionAtCaret(
  text: string, caret: number, mention: string,
): { text: string; caret: number } {
  const token = mention.startsWith('@') ? mention : `@${mention}`;
  const active = activeMentionAt(text, caret);
  const start = active?.start ?? caret;
  const end = active?.end ?? caret;
  const after = text.slice(end);
  const separator = after !== '' && !/^\s/.test(after) ? ' ' : '';
  const next = text.slice(0, start) + token + separator + after;
  return { text: next, caret: start + token.length + separator.length };
}

/** Replace exactly one token occurrence (its own range), never others. */
export function replaceTokenRange(
  text: string, token: AtomicToken, replacement: string,
): { text: string; caret: number } {
  const next = text.slice(0, token.start) + replacement + text.slice(token.end);
  return { text: next, caret: token.start + replacement.length };
}

export interface TextEdit {
  start: number; removedLength: number; insertedLength: number;
}

/** Adjust ranges for one splice edit (C-17 survival rules above). */
export function applyEditToRanges(
  tokens: readonly AtomicToken[], edit: TextEdit,
): AtomicToken[] {
  const editEnd = edit.start + edit.removedLength;
  const delta = edit.insertedLength - edit.removedLength;
  const out: AtomicToken[] = [];
  for (const token of tokens) {
    if (editEnd <= token.start) {
      // Edit wholly before (incl. pure insertion at the token start).
      out.push(delta === 0 ? token : {
        ...token, start: token.start + delta, end: token.end + delta,
      });
    } else if (edit.start >= token.end) {
      out.push(token);
    }
    // Otherwise the edit overlaps the token: it is destroyed.
  }
  return out;
}

/**
 * Expand paste placeholders for submit (C-18). Missing expansions are
 * reported, never silently shipped: callers must refuse the send
 * while `missing` is non-empty so literal placeholder text cannot
 * reach the model.
 */
export function expandPastePlaceholders(
  text: string, expansions: ReadonlyMap<string, string>,
): { text: string; missing: string[] } {
  const missing: string[] = [];
  let out = text;
  // Replace from the end so earlier ranges stay valid.
  const tokens = parseAtomicTokens(text).filter((t) => t.kind === 'paste');
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const token = tokens[i];
    const expansion = token.pasteId !== undefined
      ? expansions.get(token.pasteId) : undefined;
    if (expansion === undefined) {
      if (token.pasteId !== undefined) missing.push(token.pasteId);
      continue;
    }
    out = out.slice(0, token.start) + expansion + out.slice(token.end);
  }
  return { text: out, missing };
}

export function hasUnexpandedPastePlaceholders(text: string): boolean {
  return parseAtomicTokens(text).some((t) => t.kind === 'paste');
}
