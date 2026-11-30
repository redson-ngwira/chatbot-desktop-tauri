import { useId } from 'react';
import geometry from './geometry.json';

// A continuous reply ribbon: an open r with a forward-turning shoulder.
export default function BrandMark({
  size = 28,
  className = '',
  decorative = false,
}: {
  size?: number;
  className?: string;
  decorative?: boolean;
}) {
  const id = useId();
  return (
    <svg
      className={`brand-mark ${className}`}
      width={size}
      height={size}
      viewBox={geometry.viewBox}
      fill="none"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-labelledby={decorative ? undefined : id}
    >
      {!decorative && <title id={id}>Redchats</title>}
      <path d={geometry.path} fill="currentColor" />
    </svg>
  );
}
