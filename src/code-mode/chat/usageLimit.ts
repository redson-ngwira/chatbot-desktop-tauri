// Usage-limit banner detection (UI-SPEC: limits/health inline,
// never blocking dialogs; `Resume` pill after a quota cut-off).
// There is no error message kind — turn failures land as assistant
// rows ("Send failed: …", turn-error upserts) — so detection is
// deliberately narrow: the quota markers must appear in an
// assistant row AND that row must still be the last message in the
// thread (a cut-off the user has already moved past gets no
// banner). Pure; unit-tested beside the module.
import type { ChatMessage } from '../app/data.ts';

const USAGE_LIMIT_RE = /usage limit|\b429\b|quota/i;

/** Conservative quota markers: "usage limit", a bare 429, or "quota". */
export function isUsageLimitText(text: string): boolean {
  return USAGE_LIMIT_RE.test(text);
}

/**
 * Index of the trailing assistant row that should carry the usage
 * banner, or -1. Only the final message qualifies: once the user
 * sends anything else the cut-off is history, not a live state.
 */
export function usageLimitBannerIndex(messages: readonly ChatMessage[]): number {
  const last = messages[messages.length - 1];
  if (!last || last.kind !== 'assistant') return -1;
  return isUsageLimitText(last.text) ? messages.length - 1 : -1;
}

/** Most recent user text strictly before `index` (the Resume resend source), or null. */
export function lastUserTextBefore(
  messages: readonly ChatMessage[],
  index: number,
): string | null {
  for (let i = Math.min(index, messages.length) - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.kind === 'user' && message.text.trim() !== '') return message.text;
  }
  return null;
}
