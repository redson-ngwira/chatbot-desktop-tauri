/** The whitespace-delimited `@token` ending at the caret, if any. */
export interface MentionToken {
  /** Index of the `@` itself. */
  start: number;
  /** Text between `@` and the caret (may be empty right after typing `@`). */
  query: string;
}

/**
 * Find the @-mention token at `caret` in `text`, or `null`.
 *
 * A mention starts at a word start — `@` at index 0 or directly after
 * whitespace (mirroring the old composer's `@` guard) — and runs, without
 * whitespace, up to the caret. So `mail a@b` and `@@x` do not open the
 * picker, while `fix @src/fo` with the caret after `fo` does. A caret in
 * the middle of a token still reports the token up to the caret; picking
 * replaces the whole whitespace-delimited word (see `selectMention` in
 * `useMentionPickerNext`).
 */
export function findMentionAtCaret(
  text: string,
  caret: number | null | undefined,
): MentionToken | null {
  if (caret === null || caret === undefined || caret <= 0) return null;
  const clamped = Math.min(caret, text.length);
  let start = -1;
  for (let index = clamped - 1; index >= 0; index -= 1) {
    const char = text[index] ?? '';
    if (/\s/.test(char)) return null;
    if (char === '@') {
      start = index;
      break;
    }
  }
  if (start < 0) return null;
  if (start > 0 && !/\s/.test(text[start - 1] ?? '')) return null;
  return { start, query: text.slice(start + 1, clamped) };
}
