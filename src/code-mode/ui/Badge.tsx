import type { HTMLAttributes } from 'react';

export type BadgeVariant = 'default' | 'secondary' | 'outline' | 'destructive';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ variant = 'default', className = '', ...rest }: BadgeProps) {
  return <span className={`cm-badge cm-badge--${variant} ${className}`.trim()} {...rest} />;
}
