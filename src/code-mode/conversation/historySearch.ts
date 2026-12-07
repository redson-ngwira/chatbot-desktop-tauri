// Ctrl+R prompt-history search + ↑/↓ inline recall (C-20/C-41;
// pure state machines). Conversation owns the semantics: typing or
// pasting edits the query, matches preview in the composer, Enter
// accepts the preview into the buffer as editable text (never
// executes from search), and Esc/Ctrl+C restores the pre-search
// draft exactly (byte-exact text, caret restored). History here is
// THIS task's submitted prompts only — cross-session scope is
// sequenced later (C-21/F21) and deliberately absent: no scope
// toggle, no pooled index is consulted.

export interface HistorySearchState {
  open: boolean;
  /** Pre-search draft, restored byte-exact on cancel. */
  savedDraft: string;
  savedCaret: number;
  query: string;
  /** This task's submitted prompts at open time (oldest→newest). */
  history: readonly string[];
  /** Matches, newest first. */
  matches: string[];
  index: number;
}

export function idleHistorySearch(): HistorySearchState {
  return {
    open: false, savedDraft: '', savedCaret: 0, query: '',
    history: [], matches: [], index: 0,
  };
}

export function filterHistory(
  history: readonly string[], query: string,
): string[] {
  const q = query.trim().toLowerCase();
  const all = [...history].reverse();
  if (q === '') return all;
  return all.filter((entry) => entry.toLowerCase().includes(q));
}

export function openHistorySearch(
  draft: string, caret: number, history: readonly string[],
): HistorySearchState {
  return {
    open: true, savedDraft: draft, savedCaret: caret, query: '',
    history: [...history], matches: filterHistory(history, ''), index: 0,
  };
}

export function setHistoryQuery(
  state: HistorySearchState, query: string,
): HistorySearchState {
  if (!state.open) return state;
  return {
    ...state, query, matches: filterHistory(state.history, query), index: 0,
  };
}

export function moveHistorySelection(
  state: HistorySearchState, delta: number,
): HistorySearchState {
  if (!state.open || state.matches.length === 0) return state;
  const next = Math.min(
    state.matches.length - 1, Math.max(0, state.index + delta));
  return next === state.index ? state : { ...state, index: next };
}

/** The composer preview while searching (null = no match). */
export function previewOf(state: HistorySearchState): string | null {
  if (!state.open) return null;
  return state.matches[state.index] ?? null;
}

/**
 * Enter: accept the preview into the buffer as editable text with
 * the caret at the end. Never executes. With no match the search
 * stays open and nothing is accepted (`text: null`).
 */
export function acceptHistorySearch(state: HistorySearchState): {
  state: HistorySearchState; text: string | null; caret: number;
} {
  const preview = previewOf(state);
  if (!state.open || preview === null) {
    return { state, text: null, caret: state.savedCaret };
  }
  return {
    state: idleHistorySearch(), text: preview, caret: preview.length,
  };
}

/** Esc / Ctrl+C: restore the pre-search draft exactly. */
export function cancelHistorySearch(state: HistorySearchState): {
  state: HistorySearchState; text: string; caret: number;
} {
  return {
    state: idleHistorySearch(),
    text: state.savedDraft, caret: state.savedCaret,
  };
}

// --- Inline ↑/↓ recall over this task's prompts (C-20) --------------

export interface RecallState {
  history: readonly string[];
  /** Index into history while recalling; null = live draft. */
  index: number | null;
  /** The draft echo restored when recall steps past the newest. */
  draftEcho: string;
}

export function freshRecall(history: readonly string[]): RecallState {
  return { history: [...history], index: null, draftEcho: '' };
}

export function recallOlder(
  recall: RecallState, currentText: string,
): { text: string; recall: RecallState } {
  if (recall.history.length === 0) return { text: currentText, recall };
  if (recall.index === null) {
    const index = recall.history.length - 1;
    return {
      text: recall.history[index],
      recall: { ...recall, index, draftEcho: currentText },
    };
  }
  const index = Math.max(0, recall.index - 1);
  return {
    text: recall.history[index],
    recall: index === recall.index ? recall : { ...recall, index },
  };
}

export function recallNewer(
  recall: RecallState, currentText: string,
): { text: string; recall: RecallState } {
  if (recall.index === null || recall.history.length === 0) {
    return { text: currentText, recall };
  }
  if (recall.index < recall.history.length - 1) {
    const index = recall.index + 1;
    return { text: recall.history[index], recall: { ...recall, index } };
  }
  // Stepping past the newest restores the draft echo exactly.
  return { text: recall.draftEcho, recall: { ...recall, index: null } };
}

/**
 * Gesture condition (keyboard K5 owns the chord-level rule; this is
 * the buffer-geometry half): ↑ recalls only on the first line (or an
 * empty buffer), ↓ only on the last line. Mid-buffer arrows keep
 * caret editing. Picker-open precedence is the caller's job (C-16
 * consumes ↑/↓ before recall is consulted).
 */
export function shouldRecall(input: {
  key: 'ArrowUp' | 'ArrowDown'; text: string; caret: number;
}): boolean {
  const caret = Math.max(0, Math.min(input.caret, input.text.length));
  if (input.key === 'ArrowUp') {
    return !input.text.slice(0, caret).includes('\n');
  }
  return !input.text.slice(caret).includes('\n');
}
