import type { LucideIcon } from 'lucide-react';
import { Check, ChevronDown, ClipboardList, Code2, MessageCircle } from 'lucide-react';
import type { ComposerMode } from './composerLogic.ts';

interface ModeDef {
  id: ComposerMode;
  label: string;
  hint: string;
  icon: LucideIcon;
}

// Cursor mode menu rows (23_07_49 Plan chip; docs/agent/planning):
// Code can write/edit, Ask reads only, Plan plans before implementing.
export const MODE_DEFS: ModeDef[] = [
  { id: 'code', label: 'Code', hint: 'Can write and edit code', icon: Code2 },
  { id: 'ask', label: 'Ask', hint: "Reads but won't edit", icon: MessageCircle },
  { id: 'plan', label: 'Plan', hint: 'Plan changes before implementing', icon: ClipboardList },
];

export function modeLabel(mode: ComposerMode): string {
  return MODE_DEFS.find((m) => m.id === mode)?.label ?? 'Code';
}

export default function ModeChipMenu({
  mode,
  open,
  onOpenChange,
  onCodeModeChange,
}: {
  mode: ComposerMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCodeModeChange: (mode: ComposerMode) => void;
}) {
  const Current = MODE_DEFS.find((m) => m.id === mode)?.icon ?? Code2;
  return (
    <div className="cm-composer-wrap">
      <button
        type="button"
        className="cm-chip-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Mode: ${modeLabel(mode)}. Switch mode`}
        onClick={() => onOpenChange(!open)}
      >
        <Current size={14} aria-hidden />
        <span>{modeLabel(mode)}</span>
        <ChevronDown size={13} aria-hidden />
      </button>
      {open ? (
        <div className="cm-menu" data-align="left" role="menu" aria-label="Mode">
          {MODE_DEFS.map((def) => {
            const Icon = def.icon;
            const selected = def.id === mode;
            return (
              <button
                key={def.id}
                type="button"
                className="cm-menu-row"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  onCodeModeChange(def.id);
                  onOpenChange(false);
                }}
              >
                <Icon size={15} aria-hidden />
                <span>{def.label}</span>
                <span className="cm-menu-sub">{def.hint}</span>
                {selected ? (
                  <span className="cm-menu-fact" aria-hidden>
                    <Check size={14} />
                  </span>
                ) : null}
              </button>
            );
          })}
          <div className="cm-menu-footer">
            <span>Use</span>
            <kbd className="cm-kbd">⌃</kbd>
            <kbd className="cm-kbd">.</kbd>
            <span>to switch modes</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
