import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
interface Props {
  text: string;
  onText: (value: string) => void;
  index: number;
  count: number;
  onJump: (index: number) => void;
  onClose: () => void;
}
export default function Findbar({ text, onText, index, count, onJump, onClose }: Props) {
  return (
    <div className="find-bar">
      <Search size={15} />
      <input
        autoFocus
        aria-label="Find in this conversation"
        placeholder="Find in this conversation…"
        value={text}
        onChange={(e) => {
          onText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onJump(e.shiftKey ? index - 1 : index + 1);
          }
          if (e.key === 'Escape') onClose();
        }}
      />
      <span>{count ? `${Math.min(index + 1, count)} / ${count}` : 'No matches'}</span>
      <button
        className="icon-button"
        aria-label="Previous match"
        disabled={!count}
        onClick={() => onJump(index - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        className="icon-button"
        aria-label="Next match"
        disabled={!count}
        onClick={() => onJump(index + 1)}
      >
        <ChevronRight size={16} />
      </button>
      <button
        className="icon-button"
        aria-label="Close conversation search"
        onClick={() => onClose()}
      >
        <X size={16} />
      </button>
    </div>
  );
}
