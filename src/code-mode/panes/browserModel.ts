// Pure browser-pane fixtures + helpers (Cursor screenshots 01_18_16 landing,
// 01_18_52 / 01_19_02 annotate, 01_19_37 device bar). Local preview only:
// no live web content is ever fetched or faked here.

export interface RecentPage {
  title: string;
  url: string;
}

/** Landing "Recents" fixture (screenshot 01_18_16, Redchats naming per brief). */
export const RECENTS: RecentPage[] = [
  { title: 'Redchats Changelog', url: 'cursor.com/changelog' },
  { title: 'Redchats Docs', url: 'cursor.com/docs' },
];

/** Case-insensitive substring match over title + url; empty query keeps all. */
export function filterRecents(query: string, recents: RecentPage[] = RECENTS): RecentPage[] {
  const q = query.trim().toLowerCase();
  if (!q) return recents;
  return recents.filter((r) =>
    `${r.title} ${r.url}`.toLowerCase().includes(q),
  );
}

/**
 * True for a bare host/path or an http(s) URL with no whitespace:
 * 'cursor.com/docs', 'https://cursor.com/changelog', 'localhost:5173/x'.
 * Plain search phrases ('good agent', 'good-agent') are false.
 */
export function isUrlLike(value: string): boolean {
  const v = value.trim();
  if (!v || /\s/.test(v)) return false;
  return /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(v)
    || /^localhost(:\d+)?(\/\S*)?$/i.test(v)
    || /^(https?:\/\/)?(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/\S*)?$/.test(v)
    || /^(https?:\/\/)?\[::1\](:\d+)?(\/\S*)?$/.test(v);
}

/**
 * Target for a host-browser capture: the submitted URL when present,
 * else the query text when it is URL-like. Null when neither (the
 * pane then asks for a URL instead of capturing a blank page).
 */
export function urlFromQuery(query: string, submittedUrl: string | null): string | null {
  // CDP Page.navigate needs an absolute URL: scheme-less hosts get https://.
  const withScheme = (u: string): string => (/:\/\//.test(u) || /^(about|data):/i.test(u) ? u : `https://${u}`);
  const submitted = submittedUrl?.trim();
  if (submitted) return withScheme(submitted);
  const q = query.trim();
  return isUrlLike(q) ? withScheme(q) : null;
}

/**
 * Destination for a submitted address/search: URL-likes pass through,
 * anything else becomes a Google search URL. Empty input stays empty.
 */
export function searchUrlFor(query: string): string {
  const q = query.trim();
  if (!q) return '';
  if (isUrlLike(q)) return q;
  return `google.com/search?q=${encodeURIComponent(q)}`;
}

/** Device-bar dimensions shown while annotating (screenshot 01_19_37). */
export const DEVICE_DIMENSIONS = '412 × 915';
export const DEVICE_LABEL = 'Responsive';
export const FIT_OPTIONS = ['Fit', '100%'] as const;
export type FitMode = (typeof FIT_OPTIONS)[number];

/** One selectable region of the annotate-mode skeleton page. */
export interface AnnotateBlock {
  id: string;
  /** Element name shown on the selection chip, e.g. 'div #rso'. */
  label: string;
  kind: 'search' | 'bar' | 'result' | 'results' | 'video';
}

/** Skeleton page blocks mirroring the annotated search-results capture. */
export const ANNOTATE_BLOCKS: AnnotateBlock[] = [
  { id: 'search', label: 'div', kind: 'search' },
  { id: 'tabs', label: 'div .tabs', kind: 'bar' },
  { id: 'result', label: 'div .result', kind: 'result' },
  { id: 'results', label: 'div #rso', kind: 'results' },
  { id: 'video-1', label: 'div .video-card', kind: 'video' },
  { id: 'video-2', label: 'div .video-card', kind: 'video' },
  { id: 'footer', label: 'div .footer', kind: 'bar' },
];

/** A note left on a selected block in annotate mode. */
export interface BrowserAnnotation {
  label: string;
  text: string;
}

/** Append a trimmed note; blank text adds nothing. */
export function addAnnotation(
  annotations: BrowserAnnotation[],
  label: string,
  text: string,
): BrowserAnnotation[] {
  const trimmed = text.trim();
  if (!trimmed) return annotations;
  return [...annotations, { label, text: trimmed }];
}
