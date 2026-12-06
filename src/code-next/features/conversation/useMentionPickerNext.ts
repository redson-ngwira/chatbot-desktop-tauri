import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { findPaths as bridgeFindPaths } from '../../bridge/api';
import type { FileMatches } from '../../bridge/types';
import { findMentionAtCaret, type MentionToken } from './mentionToken';

/**
 * @-mention picker state for `ComposerNext` — extracted from the composer
 * without behaviour change. The textarea's caret (via onChange/onSelect)
 * is the source of truth for the current token; `dismissedMentionKey`
 * remembers the exact token Esc dismissed so it stays closed until the
 * token text changes or the caret leaves it. IME composition suspends
 * the picker entirely (no popup, no search; the composer's keydown guard
 * owns the keyboard and never reaches this hook's handler while composing).
 */

interface MentionSearchState {
  query: string;
  paths: string[];
  limited: boolean;
  error?: string;
}

const EMPTY_MENTION_EXCLUDED: readonly string[] = [];

/** Debounce for @-mention searches; matches the old FileFinder (180 ms). */
const MENTION_SEARCH_DEBOUNCE_MS = 180;

export interface UseMentionPickerNextOptions {
  /** Whole-composer disable; closes and suspends the picker. */
  disabled?: boolean;
  /**
   * Search used by the picker. Defaults to the bridge `findPaths(query)`
   * (`code_find_paths`). Pass `null` to disable @-mentions entirely.
   */
  findPaths?: ((query: string) => Promise<FileMatches>) | null;
  /** Paths hidden from the picker (e.g. already-attached files). */
  mentionExcludedPaths?: readonly string[];
  /** Current draft text (the token is derived from it + the caret). */
  text: string;
  /** Replace the draft text (fires the composer's onChange). */
  updateText: (next: string) => void;
  /** Notified with the picked path after the `@<path>` token is inserted. */
  onAttachFile?: (path: string) => void;
  /** The composer's internal textarea ref (caret restore after a pick). */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}

export function useMentionPickerNext({
  disabled = false,
  findPaths: findPathsProp,
  mentionExcludedPaths = EMPTY_MENTION_EXCLUDED,
  text,
  updateText,
  onAttachFile,
  textareaRef,
}: UseMentionPickerNextOptions) {
  const [mention, setMention] = useState<MentionToken | null>(null);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(null);
  const [mentionComposing, setMentionComposing] = useState(false);
  const [mentionSearch, setMentionSearch] = useState<MentionSearchState | null>(null);
  const [mentionActiveIndex, setMentionActiveIndex] = useState(0);

  const mentionsEnabled = findPathsProp !== null;
  const mentionQuery = mention?.query ?? '';
  const mentionKey = mention ? `${mention.start}:${mention.query}` : null;
  const mentionDismissed = mentionKey !== null && dismissedMentionKey === mentionKey;
  const mentionPopupOpen =
    mentionsEnabled && !disabled && !mentionComposing && mention !== null && !mentionDismissed;

  const searchForMentionQuery =
    mention && mentionSearch?.query === mention.query ? mentionSearch : undefined;
  const visibleMentionPaths = [
    ...new Set(
      (searchForMentionQuery?.paths ?? []).filter(
        (path) => !mentionExcludedPaths.includes(path),
      ),
    ),
  ];
  const effectiveMentionActiveIndex = visibleMentionPaths.length
    ? Math.min(mentionActiveIndex, visibleMentionPaths.length - 1)
    : 0;
  const activeMentionPath: string | undefined =
    visibleMentionPaths[effectiveMentionActiveIndex];
  const mentionStatus: string | null = visibleMentionPaths.length
    ? null
    : !mentionQuery
      ? 'Type to search project files'
      : searchForMentionQuery
        ? (searchForMentionQuery.error ?? 'No matching paths.')
        : 'Searching…';

  /** Re-derive the mention token from a draft + caret position. */
  function syncMention(nextText: string, caret: number | null) {
    const next =
      mentionsEnabled && !disabled ? findMentionAtCaret(nextText, caret) : null;
    setMention(next);
    if (!next) setDismissedMentionKey(null);
  }

  /** Blur: end composition and close the picker (token state cleared). */
  function closeMention() {
    setMentionComposing(false);
    setMention(null);
    setDismissedMentionKey(null);
  }

  /** Clear only the token (queued Edit loads a new draft into the box). */
  function clearMentionToken() {
    setMention(null);
    setDismissedMentionKey(null);
  }

  /* Reset the active row whenever the token under the caret changes;
   * fresh search results reset it again on arrival (below). */
  useEffect(() => {
    setMentionActiveIndex(0);
  }, [mentionKey]);

  /* Debounced @-mention search via the bridge `findPaths` (or the
   * caller's override). Empty queries never fetch — the bridge rejects
   * them and the old FileFinder showed a hint instead. Results are only
   * honoured for the exact query they were fetched for, and a superseded
   * request never lands (cleanup flag, as in FileFinder). Composition
   * suspends searching because `mentionPopupOpen` gates the query. */
  const mentionSearchQuery = mentionPopupOpen && mentionQuery ? mentionQuery : null;
  /* Read the finder through a ref so an inline override prop (new identity
   * per parent render, e.g. while streaming) cannot reset the debounce. */
  const mentionFinderRef = useRef(findPathsProp);
  useEffect(() => {
    mentionFinderRef.current = findPathsProp;
  }, [findPathsProp]);
  useEffect(() => {
    if (!mentionSearchQuery) return;
    const finder = mentionFinderRef.current ?? bridgeFindPaths;
    const query = mentionSearchQuery;
    let current = true;
    const timer = window.setTimeout(() => {
      finder(query).then(
        (result) => {
          if (!current) return;
          setMentionSearch({ query, paths: result.paths, limited: result.limited });
          setMentionActiveIndex(0);
        },
        (error: unknown) => {
          if (!current) return;
          setMentionSearch({
            query,
            paths: [],
            limited: false,
            error: error instanceof Error ? error.message : String(error),
          });
          setMentionActiveIndex(0);
        },
      );
    }, MENTION_SEARCH_DEBOUNCE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [mentionSearchQuery]);

  /**
   * Replace the current @-token (from its `@` through the end of its
   * whitespace-delimited word, so a mid-token caret doesn't strand the
   * remainder) with `@<path>`, adding a trailing space only when the
   * token ran to the end of the draft. Then notify `onAttachFile`.
   */
  function selectMention(path: string) {
    if (!mention) return;
    const tokenCaret = mention.start + 1 + mention.query.length;
    let tokenEnd = tokenCaret;
    while (tokenEnd < text.length && !/\s/.test(text[tokenEnd] ?? '')) tokenEnd += 1;
    const insertion = `@${path}${tokenEnd >= text.length ? ' ' : ''}`;
    const next = text.slice(0, mention.start) + insertion + text.slice(tokenEnd);
    const caretAfter = mention.start + insertion.length;
    updateText(next);
    setMention(null);
    /* Dismiss the just-inserted token by its new key: mid-draft picks end
     * with the caret right after the path (before existing whitespace),
     * which would otherwise re-detect — and reopen for — the same token. */
    setDismissedMentionKey(`${mention.start}:${path}`);
    setMentionSearch(null);
    setMentionActiveIndex(0);
    onAttachFile?.(path);
    // The new caret only exists once the (possibly controlled) value has
    // re-rendered, so restore it on the next frame.
    const restoreCaret = () => {
      const node = textareaRef.current;
      if (!node) return;
      node.focus();
      try {
        node.setSelectionRange(caretAfter, caretAfter);
      } catch {
        // Textarea may be mid-teardown in non-visual environments.
      }
    };
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(restoreCaret);
    } else {
      restoreCaret();
    }
  }

  /**
   * Popup-open keyboard handling (arrows/Esc/Tab/Enter-pick). Returns
   * true when the event was handled — the composer returns immediately,
   * exactly as the inline branch did. The IME composition guard lives in
   * the composer, before this is called. Tab with no active match
   * returns false and falls through (focus moves on; blur closes).
   */
  function handleMentionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!mentionPopupOpen) return false;
    if (
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      if (visibleMentionPaths.length > 0) {
        event.preventDefault();
        setMentionActiveIndex(
          event.key === 'ArrowDown'
            ? (effectiveMentionActiveIndex + 1) % visibleMentionPaths.length
            : (effectiveMentionActiveIndex - 1 + visibleMentionPaths.length) %
                visibleMentionPaths.length,
        );
      }
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (mentionKey) setDismissedMentionKey(mentionKey);
      return true;
    }
    if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) {
      if (activeMentionPath) {
        event.preventDefault();
        selectMention(activeMentionPath);
        return true;
      }
      if (event.key === 'Enter') {
        // Popup open with nothing to pick (empty query / searching /
        // no matches): swallow Enter so `@query` never sends by
        // accident mid-pick. Esc closes the popup; Enter then sends.
        event.preventDefault();
        return true;
      }
      // Tab with no active match falls through (see doc comment above).
    }
    return false;
  }

  return {
    mentionComposing,
    setMentionComposing,
    mentionPopupOpen,
    visibleMentionPaths,
    effectiveMentionActiveIndex,
    activeMentionPath,
    mentionStatus,
    mentionLimited: searchForMentionQuery?.limited ?? false,
    syncMention,
    selectMention,
    handleMentionKeyDown,
    closeMention,
    clearMentionToken,
    setMentionActiveIndex,
  };
}
