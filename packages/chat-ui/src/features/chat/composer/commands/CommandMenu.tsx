import { useCallback, useEffect, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/react-dom';
import { Check, ChevronRight } from 'lucide-react';
import type { useCommandMenu } from './useCommandMenu';
import './command-menu.css';

export default function CommandMenu({
  state,
  anchor,
  loading,
  error,
  appMentions = false,
}: {
  state: ReturnType<typeof useCommandMenu>;
  anchor: RefObject<HTMLFormElement | null>;
  loading?: boolean;
  error?: string;
  appMentions?: boolean;
}) {
  const { refs, floatingStyles, isPositioned } = useFloating({
    open: state.open,
    placement: 'bottom-start',
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(6),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
      size({
        padding: 12,
        apply({ availableHeight, availableWidth, rects, elements }) {
          Object.assign(elements.floating.style, {
            width: `${Math.min(rects.reference.width, 560, availableWidth)}px`,
            maxHeight: `${Math.max(0, Math.min(440, availableHeight))}px`,
          });
        },
      }),
    ],
  });
  const setPopup = useCallback(
    (node: HTMLDivElement | null) => {
      refs.setFloating(node);
      state.popup.current = node;
    },
    [refs.setFloating, state.popup],
  );
  useEffect(() => {
    refs.setReference(anchor.current);
  }, [anchor, refs]);
  useEffect(() => {
    if (state.open && isPositioned)
      document
        .getElementById(`${state.id}-${state.activeIndex}`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [state.open, state.id, state.activeIndex, state.current?.id, isPositioned]);
  if (!state.open) return null;
  return createPortal(
    <div
      ref={setPopup}
      className="slash-popup"
      style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
      onPointerDown={(event) => {
        event.preventDefault();
      }}
    >
      {state.page && (
        <div className="slash-submenu-title">
          {state.page}
          <span>Esc to go back</span>
        </div>
      )}
      <div
        id={state.id}
        role="listbox"
        aria-label={appMentions ? 'Mention an app' : (state.page ?? 'Commands and skills')}
        className="slash-results"
      >
        {state.results.map((entry, index) => {
          const Icon = entry.icon;
          const heading = index === 0 || state.results[index - 1].group !== entry.group;
          return (
            <div key={entry.id} role="presentation">
              {heading && (
                <div className="slash-group" role="presentation">
                  {entry.group}
                </div>
              )}
              <div
                id={`${state.id}-${index}`}
                role="option"
                aria-selected={index === state.activeIndex}
                className={`slash-option ${index === state.activeIndex ? 'active' : ''}`}
                onPointerMove={(event) => {
                  if (event.pointerType === 'mouse') state.setActive(index);
                }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => state.choose(entry)}
              >
                <Icon size={17} strokeWidth={1.6} aria-hidden="true" />
                <span className="slash-option-text">
                  <span className="slash-label">{entry.label}</span>
                  <span className="slash-description">{entry.description}</span>
                </span>
                {entry.selected && <Check size={15} aria-label="Selected" />}
                {entry.children ? (
                  <ChevronRight size={15} aria-hidden="true" />
                ) : (
                  entry.group === 'Your skills' && (
                    <span className="slash-shortcut">/{entry.name}</span>
                  )
                )}
              </div>
            </div>
          );
        })}
        {!state.results.length && (
          <div className="slash-empty" role="option" aria-disabled="true">
            {appMentions
              ? 'No matching connected apps.'
              : loading
                ? 'Loading your skills…'
                : 'No matching commands or skills.'}
          </div>
        )}
      </div>
      <div className="slash-footer">
        <p className="slash-preview">
          {state.current?.description ??
            (appMentions
              ? 'Type an app name to narrow the list.'
              : 'Choose an installed skill, or start with // to send slash text literally.')}
        </p>
        {loading && state.results.length > 0 && <p role="status">Loading your skills…</p>}
        {error && <p role="status">Skills could not load. Open Skills to retry.</p>}
        <div className="slash-key-hints" aria-hidden="true">
          <span>↑↓ Navigate</span>
          <span>Enter Select</span>
          <span>Esc Close</span>
        </div>
        <span className="sr-only" role="status">
          {state.results.length} suggestions available. Use arrow keys to navigate, Enter to select,
          and Escape to close.
        </span>
      </div>
    </div>,
    document.body,
  );
}
