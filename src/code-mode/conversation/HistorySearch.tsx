// Ctrl+R prompt-history search surface (C-41; conversation owns
// the semantics, keyboard K5 binds the chord). While open, the
// composer shows the match preview (ComposeBox renders previewOf
// into the resident textarea) and this bar's query input owns
// typing/pasting: editing the query re-filters this task's
// submitted prompts. Enter accepts the preview into the buffer as
// editable text — accept-to-edit, never execute from search.
// Esc/Ctrl+C restores the pre-search draft exactly. Scope is this
// task only (default and only scope until C-21/F21 lands a pooled
// index); the label says so.

import { useEffect, useRef } from 'react';
import type { HistorySearchState } from './historySearch.ts';
import { previewOf } from './historySearch.ts';

export interface HistorySearchProps {
  state: HistorySearchState;
  onQueryChange(query: string): void;
  onMove(delta: number): void;
  onSelectIndex(index: number): void;
  onAccept(): void;
  onCancel(): void;
}

export function HistorySearch(props: HistorySearchProps) {
  const { state } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (state.open) inputRef.current?.focus({ preventScroll: true });
  }, [state.open]);
  if (!state.open) return null;
  const preview = previewOf(state);
  return (
    <div className="cm-conv-history" role="search" aria-label="Prompt history search">
      <label className="cm-conv-history-query">
        <span>Search this task’s prompts</span>
        <input ref={inputRef} value={state.query}
          placeholder="Type to filter — preview appears in the composer"
          aria-label="History search query"
          onChange={(e) => props.onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.defaultPrevented) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              props.onMove(e.key === 'ArrowDown' ? 1 : -1);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              props.onAccept();
            } else if (e.key === 'Escape' ||
              ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c')) {
              e.preventDefault();
              props.onCancel();
            }
          }} />
      </label>
      <span className="cm-conv-note" role="status">
        {state.matches.length === 0
          ? 'No matching prompts in this task.'
          : preview !== null
            ? `Preview: ${preview.slice(0, 120)}${preview.length > 120 ? '…' : ''} (${state.index + 1}/${state.matches.length})`
            : `No matching prompts in this task.`}
      </span>
      <span className="cm-conv-note">
        Enter accepts into the composer · Esc or Ctrl+C restores your draft
      </span>
      {state.matches.length > 0 ? (
        <div className="cm-conv-history-list" role="listbox" aria-label="Matching prompts">
          {state.matches.map((entry, i) => (
            <button key={`${i}-${entry.slice(0, 32)}`} type="button"
              role="option" aria-selected={i === state.index}
              className={`cm-conv-history-item${i === state.index ? ' cm-conv-selected' : ''}`}
              onClick={() => props.onSelectIndex(i)}>
              {entry.slice(0, 140)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
