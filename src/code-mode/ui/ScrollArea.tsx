import type { HTMLAttributes } from 'react';

/** Thin styled scroll container (native overflow; styled scrollbar in ui.css). */
export function ScrollArea({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`cm-scroll-area ${className}`.trim()} {...rest}>
      <div className="cm-scroll-area-viewport">{children}</div>
    </div>
  );
}
