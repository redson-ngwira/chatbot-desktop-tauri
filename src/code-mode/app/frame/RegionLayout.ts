// K6 roving-tabindex index math for region/tab strips (keyboard-focus
// spec). Extracted from the retired pre-rebuild shell frame so the
// keymap15b oracle keeps its import path; pure, node-testable.

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export function rovingTabIndex(currentIndex: number, key: string, count: number): number {
  if (!(count > 0)) return -1;
  const current = Math.min(count - 1, Math.max(0, Math.floor(finiteOr(currentIndex, 0))));
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown': return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp': return (current - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return current;
  }
}
