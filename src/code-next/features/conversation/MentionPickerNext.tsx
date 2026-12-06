import { useEffect, useRef } from 'react';

/**
 * Presentational @-mention file picker for `ComposerNext` — ported by
 * reimplementation from the old `FileFinder` list (search results from
 * `code_find_paths`, "partial results" wording), without its dialog/input:
 * the composer textarea owns focus, caret, and keyboard handling, so this
 * popup is a non-focusable listbox the textarea drives via
 * `aria-activedescendant` (see `mentionOptionId`).
 *
 * Behaviour notes:
 * - Mouse selection uses `onMouseDown` + `preventDefault` so the textarea
 *   never blurs (and closes / loses its caret) before the pick lands.
 * - Hovering an option moves the active index, mirroring keyboard nav.
 * - With no paths it renders `status` instead of an empty listbox
 *   ("Type to search project files", "Searching…", "No matching paths.",
 *   or a search error supplied by the composer).
 *
 * Expected CSS hooks (added with the composer stylesheet slice):
 *   .cn-composer-input-wrap          position: relative anchor
 *   .cn-composer-mention             absolute popup below the textarea
 *   .cn-composer-mention-list        scrollable results list
 *   .cn-composer-mention-option      one result row
 *   .cn-composer-mention-option-is-active   active row
 *   .cn-composer-mention-status      empty/searching line
 *   .cn-composer-mention-limited     partial-results footer
 */

export interface MentionPickerNextProps {
  /** Listbox id; option ids derive from it via `mentionOptionId`. */
  id: string;
  /** Project-relative paths to show (already filtered/deduped by caller). */
  paths: readonly string[];
  /** Index of the active option (drives aria-activedescendant in caller). */
  activeIndex: number;
  /** Line shown when `paths` is empty (searching / no matches / error). */
  status?: string | null;
  /** Show the "partial results" footer under a non-empty list. */
  limited?: boolean;
  onSelect: (path: string) => void;
  /** Mouse hover moves the active option. */
  onHover?: (index: number) => void;
}

/** Option element id for `index` — shared with the combobox owner's
 *  `aria-activedescendant` wiring in `ComposerNext`. */
export function mentionOptionId(listboxId: string, index: number): string {
  return `${listboxId}-option-${index}`;
}

export function MentionPickerNext({
  id,
  paths,
  activeIndex,
  status,
  limited = false,
  onSelect,
  onHover,
}: MentionPickerNextProps) {
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the keyboard-active row visible when navigating past the fold.
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (active && typeof active.scrollIntoView === 'function') {
      try {
        active.scrollIntoView({ block: 'nearest' });
      } catch {
        // Non-visual environments (jsdom) may not implement scrolling.
      }
    }
  }, [activeIndex, paths]);

  return (
    <div className="cn-composer-mention">
      {paths.length > 0 ? (
        <>
          <ul
            ref={listRef}
            id={id}
            role="listbox"
            aria-label="Project files"
            className="cn-composer-mention-list"
          >
            {paths.map((path, index) => {
              const isActive = index === activeIndex;
              return (
                <li
                  key={path}
                  id={mentionOptionId(id, index)}
                  role="option"
                  aria-selected={isActive}
                  className={
                    isActive
                      ? 'cn-composer-mention-option cn-composer-mention-option-is-active'
                      : 'cn-composer-mention-option'
                  }
                  onMouseEnter={() => onHover?.(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onSelect(path);
                  }}
                >
                  {path}
                </li>
              );
            })}
          </ul>
          {limited && (
            <p className="cn-composer-mention-limited">
              Showing partial results. Refine your search for more precision.
            </p>
          )}
        </>
      ) : (
        <p className="cn-composer-mention-status" role="status">
          {status ?? 'No matching paths.'}
        </p>
      )}
    </div>
  );
}

export default MentionPickerNext;
