// Session navigation history for the appbar back/forward buttons
// (Cursor agents window top-left arrows). Pure stack + index so the
// behaviour is node-testable without a DOM.

export interface NavHistory {
  stack: string[];
  index: number;
}

export function initialHistory(firstId: string | null): NavHistory {
  return firstId === null ? { stack: [], index: -1 } : { stack: [firstId], index: 0 };
}

/** Push a newly-visited session, truncating any forward entries. */
export function navPush(history: NavHistory, id: string): NavHistory {
  if (history.stack[history.index] === id) return history;
  const stack = [...history.stack.slice(0, history.index + 1), id];
  return { stack, index: stack.length - 1 };
}

export function navRemove(history: NavHistory, id: string): NavHistory {
  const stack = history.stack.filter((entry) => entry !== id);
  const previous = history.stack.slice(0, history.index + 1).filter((entry) => entry !== id).length;
  return { stack, index: previous - 1 };
}

export function navBack(history: NavHistory): { history: NavHistory; id: string | null } {
  if (history.index <= 0) return { history, id: null };
  const index = history.index - 1;
  return { history: { ...history, index }, id: history.stack[index] ?? null };
}

export function navForward(history: NavHistory): { history: NavHistory; id: string | null } {
  if (history.index >= history.stack.length - 1) return { history, id: null };
  const index = history.index + 1;
  return { history: { ...history, index }, id: history.stack[index] ?? null };
}

export function canGoBack(history: NavHistory): boolean {
  return history.index > 0;
}

export function canGoForward(history: NavHistory): boolean {
  return history.index < history.stack.length - 1;
}
