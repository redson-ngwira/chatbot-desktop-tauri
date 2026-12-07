export interface SeparatorProps {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export function Separator({ orientation = 'horizontal', className = '' }: SeparatorProps) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={`cm-separator cm-separator--${orientation} ${className}`.trim()}
    />
  );
}
