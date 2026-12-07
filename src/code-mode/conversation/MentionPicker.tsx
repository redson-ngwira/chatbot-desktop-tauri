// Anchored inline `@` picker (C-16; combobox model per K2: the
// textarea keeps focus, arrows move a virtual highlight — key
// handling lives in ComposeBox, this file renders + filters).
// Bound to the caret token: Tab/Enter insert at the caret plus one
// separator, Esc dismisses only that token occurrence, focus stays
// at the caret throughout.

export interface MentionItem {
  id: string;
  label: string;
  detail?: string;
  kind?: 'file' | 'path' | 'symbol';
}

/** Display filter as typed (provider ranking is files-folder owned). */
export function filterMentionItems(
  items: readonly MentionItem[], query: string,
): MentionItem[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...items];
  return items.filter((item) =>
    item.label.toLowerCase().includes(q) ||
    (item.detail?.toLowerCase().includes(q) ?? false));
}

export interface MentionPickerProps {
  items: readonly MentionItem[];
  query: string;
  selectedIndex: number;
  onSelect(item: MentionItem): void;
  onHover?(index: number): void;
}

export function MentionPicker(props: MentionPickerProps) {
  const filtered = filterMentionItems(props.items, props.query);
  if (filtered.length === 0) {
    return (
      <div className="cm-conv-picker cm-conv-picker-empty" role="listbox"
        aria-label="Mentions">
        <p className="cm-conv-note">No matching paths</p>
      </div>
    );
  }
  const selected = Math.min(props.selectedIndex, filtered.length - 1);
  return (
    <div className="cm-conv-picker" role="listbox" aria-label="Mentions"
      aria-activedescendant={`cm-mention-${selected}`}>
      {filtered.map((item, i) => (
        <button key={item.id} type="button" id={`cm-mention-${i}`}
          role="option" aria-selected={i === selected}
          className={`cm-conv-picker-item${i === selected ? ' cm-conv-selected' : ''}`}
          onMouseEnter={() => props.onHover?.(i)}
          onClick={() => props.onSelect(item)}>
          <span className="cm-conv-picker-label">{item.label}</span>
          {item.detail !== undefined && item.detail !== '' ? (
            <span className="cm-conv-picker-detail">{item.detail}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
