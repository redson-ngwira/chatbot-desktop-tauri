import type { ReactNode } from 'react';

export interface TooltipProps {
  /** Tooltip text (rendered by CSS from data-tip; no JS positioning). */
  label: string;
  side?: 'top' | 'bottom';
  className?: string;
  children?: ReactNode;
}

/** CSS-only tooltip: shows on hover / focus-within of the wrapped trigger. */
export function Tooltip({ label, side = 'top', className = '', children }: TooltipProps) {
  return (
    <span className={`cm-tooltip cm-tooltip--${side} ${className}`.trim()} data-tip={label}>
      {children}
    </span>
  );
}
