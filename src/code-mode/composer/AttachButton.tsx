import { Plus } from 'lucide-react';

/** Circle ghost [+] — in Cursor this opens the @-mention context menu. */
export default function AttachButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="cm-icon-btn"
      aria-label="Attach context (@)"
      title="Attach context (@)"
      onClick={onClick}
    >
      <Plus size={17} aria-hidden />
    </button>
  );
}
