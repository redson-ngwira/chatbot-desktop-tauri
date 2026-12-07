// Ghost-suggestion hook (C-52): owns the per-episode dismissal
// state around the pure ghostModel machine. Split from
// useComposeInteraction.ts for the file-size budget (that hook
// sits at 293/300 lines); ComposeBox wires it additively beside
// the main interaction hook. Episode rule: Esc dismisses for the
// current empty-buffer episode; typing (non-empty draft) or a new
// suggestion text begins a fresh episode.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  decideGhostKey, ghostFromSeam, ghostTextForDraft, resolveGhostFromSeam,
  type GhostSuggestion, type GhostSuggestionSeam,
} from './ghostModel.ts';

export interface UseGhostSuggestionDeps {
  draft: string;
  /** Accept = insert as editable buffer text (never send). */
  onAccept(text: string): void;
}

export function useGhostSuggestion(
  seam: GhostSuggestionSeam,
  deps: UseGhostSuggestionDeps,
) {
  const syncSuggestion = useMemo(
    () => ghostFromSeam(seam, deps.draft), [seam, deps.draft]);
  const [asyncSuggestion, setAsyncSuggestion] = useState<GhostSuggestion | null>(null);
  const bufferEmpty = deps.draft === '';
  useEffect(() => {
    if (!bufferEmpty || syncSuggestion !== null) return;
    let alive = true;
    void resolveGhostFromSeam(seam, deps.draft)
      .then((g) => { if (alive) setAsyncSuggestion(g); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seam, bufferEmpty]);
  const suggestion = syncSuggestion ?? asyncSuggestion;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const wasEmptyRef = useRef(deps.draft === '');

  // Typing real text ends the episode: a later return to the empty
  // buffer may show a (possibly new) suggestion again.
  if (deps.draft !== '' && wasEmptyRef.current) {
    wasEmptyRef.current = false;
    if (dismissedKey !== null) setDismissedKey(null);
  } else if (deps.draft === '') {
    wasEmptyRef.current = true;
  }

  const episodeKey = suggestion?.text ?? null;
  const dismissed = dismissedKey !== null && dismissedKey === episodeKey;
  const visibleText = dismissed
    ? null
    : ghostTextForDraft(deps.draft, suggestion);

  /** Returns true when the key was consumed (accept/dismiss). */
  const handleKey = (e: React.KeyboardEvent): boolean => {
    const caretAtEnd = (() => {
      const el = e.currentTarget as HTMLTextAreaElement | null;
      return el === null || el.selectionStart === null
        ? deps.draft === ''
        : el.selectionStart === el.value.length;
    })();
    const decision = decideGhostKey({
      key: e.key, ghost: visibleText, caretAtEnd,
      repeat: e.repeat,
      isComposing: e.nativeEvent.isComposing,
    });
    if (decision.action === 'accept') {
      e.preventDefault();
      deps.onAccept(decision.text);
      return true;
    }
    if (decision.action === 'dismiss') {
      e.preventDefault();
      setDismissedKey(episodeKey);
      return true;
    }
    return false; // Enter falls through: never accepts/sends ghost.
  };

  return { visibleText, suggestion, handleKey };
}
