// Artifact-link target extraction (pure). A `canvas:` markdown link is a
// pane target, not a web URL: the scheme is stripped here so the host can
// open the named canvas/file instead of discarding it.

/** `canvas://storefront` -> `storefront`; `canvas:foo.canvas.tsx` -> `foo.canvas.tsx`. */
export function canvasLinkTarget(href: string): string | null {
  const trimmed = href.trim();
  if (!/^canvas:/i.test(trimmed)) return null;
  const target = trimmed.slice('canvas:'.length).replace(/^\/\//, '').replace(/\/+$/, '').trim();
  return target === '' ? null : target;
}
