import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Briefcase,
  Coffee,
  Compass,
  Folder,
  Gift,
  GraduationCap,
  Heart,
  Image,
  Laptop,
  Music,
  PenTool,
  Search,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const ICONS: { name: string; Icon: LucideIcon }[] = [
  { name: 'briefcase', Icon: Briefcase },
  { name: 'laptop', Icon: Laptop },
  { name: 'box', Icon: Box },
  { name: 'learning', Icon: GraduationCap },
  { name: 'write', Icon: PenTool },
  { name: 'compass', Icon: Compass },
  { name: 'code', Icon: Sparkles },
  { name: 'image', Icon: Image },
  { name: 'music', Icon: Music },
  { name: 'gift', Icon: Gift },
  { name: 'coffee', Icon: Coffee },
  { name: 'trophy', Icon: Trophy },
  { name: 'heart', Icon: Heart },
  { name: 'folder', Icon: Folder },
];

const COLORS = ['#111', '#e63946', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];

export default function ProjectIconPicker({
  icon,
  color,
  disabled,
  onChange,
}: {
  icon: string;
  color: string;
  disabled: boolean;
  onChange: (icon: string, color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const Current = ICONS.find((item) => item.name === icon)?.Icon ?? Folder;
  const visible = ICONS.filter((item) => item.name.includes(query.trim().toLowerCase()));
  return (
    <div className="project-icon-picker" ref={root}>
      <button
        type="button"
        className="project-icon-trigger"
        disabled={disabled}
        aria-label="Choose project icon"
        onClick={() => setOpen(!open)}
      >
        <Current size={17} color={color} />
      </button>
      {open && (
        <div className="project-icon-menu">
          <label>
            <Search size={14} />
            <input
              autoFocus
              aria-label="Search icons"
              placeholder="Search icons"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="project-icon-colors">
            {COLORS.map((value) => (
              <button
                key={value}
                type="button"
                aria-label={`Color ${value}`}
                className={color === value ? 'is-active' : ''}
                style={{ background: value }}
                onClick={() => onChange(icon, value)}
              />
            ))}
          </div>
          <div className="project-icon-grid">
            {visible.map(({ name, Icon }) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                onClick={() => {
                  onChange(name, color);
                  setOpen(false);
                }}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
