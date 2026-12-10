// Assistant feedback vote persistence. There is no feedback backend: a
// vote is stored locally, keyed by (session id, message id), and is never
// described as "sent to a server". Kept dependency-free so `node --test`
// can exercise the store directly with an injected Storage-shaped object.

export type FeedbackVote = 'up' | 'down';
export type VoteMap = Record<string, FeedbackVote>;

/** Minimal Storage surface (satisfied by window.localStorage and test fakes). */
export interface VoteStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const FEEDBACK_STORAGE_KEY = 'redchats.chat.feedback.v1';

/** Composite key: the separator cannot occur in a host id or message id. */
export function voteKey(sessionId: string, messageId: string): string {
  return `${sessionId}\u0000${messageId}`;
}

/** Return a new map with the vote set, or the key removed when `vote` is null. */
export function applyVote(
  map: VoteMap,
  sessionId: string,
  messageId: string,
  vote: FeedbackVote | null,
): VoteMap {
  const next = { ...map };
  const key = voteKey(sessionId, messageId);
  if (vote === null) delete next[key];
  else next[key] = vote;
  return next;
}

/** Tolerate missing/corrupt storage: a bad payload is an empty vote map. */
export function parseVoteMap(raw: string | null): VoteMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: VoteMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === 'up' || value === 'down') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** localStorage may be absent (SSR/tests) or throw (private mode). */
export function defaultVoteStorage(): VoteStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function readVoteMap(storage?: VoteStorage): VoteMap {
  if (!storage) return {};
  try {
    return parseVoteMap(storage.getItem(FEEDBACK_STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeVoteMap(storage: VoteStorage | undefined, map: VoteMap): void {
  if (!storage) return;
  try {
    storage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* Storage quota/private mode: the in-memory vote still applies this render. */
  }
}

export function loadVote(
  storage: VoteStorage | undefined,
  sessionId: string,
  messageId: string,
): FeedbackVote | null {
  return readVoteMap(storage)[voteKey(sessionId, messageId)] ?? null;
}

/** Click semantics: clicking the active vote again clears it. */
export function castVote(
  storage: VoteStorage | undefined,
  sessionId: string,
  messageId: string,
  vote: FeedbackVote,
): VoteMap {
  const current = loadVote(storage, sessionId, messageId);
  const next = applyVote(readVoteMap(storage), sessionId, messageId, current === vote ? null : vote);
  writeVoteMap(storage, next);
  return next;
}
