import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { CommandEntry } from './types';
import { builtinCommands, commandQuery, filterCommands, parseCommand } from './parser';

export function useCommandMenu({
  draft,
  setDraft,
  entries,
  editor,
  disabled,
  onError,
  matchToken,
}: {
  draft: string;
  setDraft: (value: string) => void;
  entries: CommandEntry[];
  editor: RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
  onError: (message: string) => void;
  matchToken?: (
    value: string,
    caret: number,
  ) => { query: string; start: number; end: number } | undefined;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [active, setActive] = useState('');
  const [page, setPage] = useState<{ entry: CommandEntry; original: string; suffix: string }>();
  const popup = useRef<HTMLDivElement | null>(null);
  const originalDraft = useRef<string | null>(null);
  const token = matchToken?.(draft, caret);
  const query = matchToken
    ? token?.query
    : page
      ? draft.replace(/^\//, '')
      : commandQuery(draft, caret);
  const results = filterCommands(page?.entry.children ?? entries, query ?? '');
  const open = focused && !disabled && query !== undefined && dismissed !== draft;
  const activeIndex = Math.max(
    0,
    results.findIndex((entry) => entry.id === active),
  );
  const current = results[activeIndex];
  const focus = (value: string, position = value.length) =>
    requestAnimationFrame(() => {
      const input = editor.current;
      if (!input?.isConnected) return;
      input.focus();
      input.setSelectionRange(position, position);
      setCaret(position);
    });
  function close() {
    const value = originalDraft.current ?? page?.original ?? draft;
    if (page || originalDraft.current !== null) {
      setDraft(value);
      setPage(undefined);
    }
    originalDraft.current = null;
    setDismissed(value);
  }
  function choose(entry: CommandEntry, direct = false) {
    if (disabled) return;
    if (matchToken) {
      if (!token || entry.choose?.() === false) return;
      const suffix = draft.slice(token.end);
      const prefix = draft.slice(0, token.start) + (entry.prefix ?? '');
      const nextDraft = prefix + (suffix.startsWith(' ') ? suffix.slice(1) : suffix);
      setDraft(nextDraft);
      setDismissed(nextDraft);
      setActive('');
      focus(nextDraft, prefix.length);
      return;
    }
    const command = parseCommand(draft);
    const suffix =
      page?.suffix ??
      command?.arguments ??
      (/^\/\s/.test(draft) ? draft.slice(1).replace(/^[\t ]/, '') : '');
    if (entry.children) {
      const initialQuery = direct ? (command?.arguments.trim() ?? '') : '';
      setPage({ entry, original: draft, suffix: direct ? '' : suffix });
      setDraft('/' + initialQuery);
      setCaret(initialQuery.length + 1);
      setActive('');
      setDismissed(null);
      focus('/' + initialQuery);
      return;
    }
    if (entry.choose?.() === false) return;
    originalDraft.current = null;
    setPage(undefined);
    const nextDraft = (entry.prefix ?? '') + suffix;
    setDraft(nextDraft);
    setDismissed(nextDraft);
    setActive('');
    if (entry.keepFocus !== false) focus(nextDraft);
  }
  function submit() {
    if (disabled) return true;
    if (page) {
      if (current) choose(current);
      else onError('No matching model. Change the search or press Escape to go back.');
      return true;
    }
    if (open) {
      if (current) choose(current);
      else if (matchToken) return false;
      else
        onError(
          'No matching command. Choose an installed skill, or start with // to send slash text literally.',
        );
      return true;
    }
    if (matchToken) return false;
    const command = parseCommand(draft);
    if (command && !command.qualified && builtinCommands.has(command.name)) {
      const entry = entries.find((value) => value.name === command.name);
      if (entry) choose(entry, true);
      else onError('This command is unavailable with the current account, model or response mode.');
      return true;
    }
    return false;
  }
  useEffect(() => {
    if (!open && !page) return;
    const outside = (event: PointerEvent) => {
      if (event.target !== editor.current && !popup.current?.contains(event.target as Node))
        close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  });
  return {
    id,
    open,
    results,
    current,
    activeIndex,
    popup,
    page: page?.entry.label,
    choose,
    start() {
      if (parseCommand(draft) || /^\/(?:[ \t\r\n]|$)/.test(draft)) {
        originalDraft.current = null;
        setPage(undefined);
        setDismissed(null);
        setActive('');
        focus(draft, parseCommand(draft)?.end ?? 1);
        return;
      }
      originalDraft.current = draft;
      const value = `/${draft ? ' ' + draft : ''}`;
      setPage(undefined);
      setDraft(value);
      setDismissed(null);
      setActive('');
      focus(value, 1);
    },
    close,
    submit,
    setActive: (index: number) => setActive(results[index]?.id ?? ''),
    inputProps: {
      role: open ? ('combobox' as const) : undefined,
      'aria-autocomplete': open ? ('list' as const) : undefined,
      'aria-expanded': open ? true : undefined,
      'aria-controls': open ? id : undefined,
      'aria-activedescendant': open && current ? `${id}-${activeIndex}` : undefined,
      'aria-haspopup': open ? ('listbox' as const) : undefined,
      onFocus: () => {
        setFocused(true);
        setDismissed(null);
        setCaret(editor.current?.selectionStart ?? draft.length);
      },
      onBlur: () => {
        setFocused(false);
        close();
      },
      onSelect: () => {
        const input = editor.current;
        setCaret(input && input.selectionStart === input.selectionEnd ? input.selectionStart : -1);
      },
    },
    keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
      if (
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (event.shiftKey && event.key !== 'Escape') ||
        disabled
      )
        return false;
      if (event.key === 'Escape' && (open || page)) {
        event.preventDefault();
        event.stopPropagation();
        if (page) {
          const original = page.original;
          setPage(undefined);
          setDraft(original);
          setDismissed(null);
          focus(original, parseCommand(original)?.end ?? 1);
        } else close();
        return true;
      }
      if (!open && event.key === 'ArrowDown' && query !== undefined) {
        event.preventDefault();
        setDismissed(null);
        return true;
      }
      if (!open) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (results.length)
          setActive(
            results[
              (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
            ].id,
          );
        return true;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        if (matchToken && !current) return false;
        event.preventDefault();
        submit();
        return true;
      }
      if (event.key === 'Tab') close();
      return false;
    },
  };
}
