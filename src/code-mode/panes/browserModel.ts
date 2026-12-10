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
 * Destination for a submitted address/search: absolute URL (scheme
 * added for bare hosts — https, except loopback/dev binds which keep
 * http) or a Google search URL for plain phrases. Empty stays empty.
 * Rust re-validates, so a schemeless value would still work, but the
 * pane and the headless capture both need absolute URLs.
 */
export function searchUrlFor(query: string): string {
  const q = query.trim();
  if (!q) return '';
  if (!isUrlLike(q)) return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  if (/:\/\//.test(q)) return q;
  if (/^localhost(:\d+)?(\/|$)/i.test(q) || /^(https?:\/\/)?(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/|$)/.test(q)
    || /^(https?:\/\/)?\[::1\]/i.test(q)) {
    return `http://${q}`;
  }
  return `https://${q}`;
}

/** Screenshot-annotate point label, e.g. 'point 42%/17%' (percent of image). */
export function pointLabel(xPct: number, yPct: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  return `point ${clamp(xPct)}%/${clamp(yPct)}%`;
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

/** A note left on a selected block. Optional selector/tag/elementText carry
 * real `agent_browser_pick` identity (absent on point fallback); xPct/yPct
 * anchor numbered markers (absent on fixture notes). */
export interface BrowserAnnotation {
  label: string;
  text: string;
  sourceUrl?: string;
  selector?: string;
  tag?: string;
  elementText?: string;
  xPct?: number;
  yPct?: number;
}
/** CSS-pixel page point for `agent_browser_pick` from a screenshot-relative
 * percent point. Screenshot width/height are CSS pixels (PNG is dpr-scaled)
 * and pick uses CSS `elementFromPoint`, so percent × CSS viewport maps —
 * no dpr division. Null on missing/degenerate viewport; percents clamp. */
export function pagePointForPercent(
  xPct: number, yPct: number,
  viewport: { width: number; height: number } | null | undefined,
): { x: number; y: number } | null {
  if (!viewport || !(viewport.width > 0) || !(viewport.height > 0)) return null;
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
  return {
    x: Math.round((clamp(xPct) / 100) * viewport.width),
    y: Math.round((clamp(yPct) / 100) * viewport.height),
  };
}

/** Cursor-style chip: `div#rso` for id selectors, else selector path/tag/'element'. */
export function pickChipLabel(pick: { selector?: string; tag?: string }): string {
  const selector = pick.selector?.trim() ?? '';
  const tag = pick.tag?.trim().toLowerCase() ?? '';
  if (selector.startsWith('#')) return tag ? `${tag}${selector}` : selector;
  return selector || tag || 'element';
}

/** Picked-element rect as percents of the screenshot viewport (outline box). */
export function pickRectPercents(
  rect: { x: number; y: number; width: number; height: number },
  viewport: { width: number; height: number } | null | undefined,
): { xPct: number; yPct: number; widthPct: number; heightPct: number } | null {
  if (!viewport || !(viewport.width > 0) || !(viewport.height > 0)) return null;
  const pct = (v: number, max: number) => (Number.isFinite(v) ? Math.round(Math.max(0, Math.min(100, (v / max) * 100)) * 100) / 100 : 0);
  const xPct = pct(rect.x, viewport.width);
  const yPct = pct(rect.y, viewport.height);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  return {
    xPct, yPct,
    widthPct: round2(Math.min(pct(rect.width, viewport.width), 100 - xPct)),
    heightPct: round2(Math.min(pct(rect.height, viewport.height), 100 - yPct)),
  };
}

// ---- real recents history (persisted; fixtures above are preview-only) ----

/** localStorage key for the real submitted-URL history. */
export const RECENTS_STORAGE_KEY = 'redchats.browser.recents.v1';
/** Newest-first history cap. */
export const RECENT_LIMIT = 20;

/** Minimal storage seam (localStorage-shaped; tests pass a fake). */
export interface RecentsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultRecentsStorage(): RecentsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // storage access can throw in locked-down webviews
  }
}

/** Parse stored recents JSON; anything malformed reads as empty. */
export function parseRecents(raw: string | null): RecentPage[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const out: RecentPage[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { title, url } = item as { title?: unknown; url?: unknown };
    if (typeof url !== 'string' || url.trim() === '') continue;
    out.push({ title: typeof title === 'string' ? title : url, url });
    if (out.length >= RECENT_LIMIT) break;
  }
  return out;
}

/**
 * Prepend a submitted page (newest-first), deduped by URL and capped.
 * A blank URL changes nothing.
 */
export function withRecent(
  recents: RecentPage[],
  entry: RecentPage,
  limit: number = RECENT_LIMIT,
): RecentPage[] {
  const url = entry.url.trim();
  if (!url) return recents;
  const clean: RecentPage = { title: entry.title.trim() || url, url };
  return [clean, ...recents.filter((r) => r.url !== url)].slice(0, limit);
}

/** Stored history, newest-first; empty when storage is absent/unreadable. */
export function loadStoredRecents(storage: RecentsStorage | null = defaultRecentsStorage()): RecentPage[] {
  if (!storage) return [];
  try {
    return parseRecents(storage.getItem(RECENTS_STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Persist history; storage failures are swallowed (pane keeps in-memory state). */
export function storeRecents(
  recents: RecentPage[],
  storage: RecentsStorage | null = defaultRecentsStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(recents.slice(0, RECENT_LIMIT)));
  } catch { /* quota / locked storage: history stays session-local */ }
}

/** Forget stored history (Clear Browsing History). */
export function clearStoredRecents(storage: RecentsStorage | null = defaultRecentsStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(RECENTS_STORAGE_KEY);
  } catch { /* see storeRecents */ }
}

function annotationHeader(context: { url?: string | null; query?: string }): string {
  const where = context.url?.trim() || context.query?.trim() || '';
  return where ? `Browser annotations for ${where}:` : 'Browser annotations:';
}

/** One numbered line: label + pick detail (when present), then note text. */
function annotationLine(note: BrowserAnnotation, number: number): string {
  const details: string[] = [];
  if (note.sourceUrl) details.push(note.sourceUrl);
  if (note.selector && note.selector !== note.label) details.push(`selector ${note.selector}`);
  if (note.tag) details.push(`tag ${note.tag}`);
  if (note.elementText) details.push(`"${note.elementText}"`);
  const head = details.length > 0 ? `${note.label} (${details.join(' · ')})` : note.label;
  return `${number}. ${head}: ${note.text}`;
}

/** One agent message: submitted address/query context, then one numbered
 * line per note (selector identity included when picked). Empty -> ''. */
export function composeAnnotationMessage(
  annotations: BrowserAnnotation[],
  context: { url?: string | null; query?: string } = {},
): string {
  if (annotations.length === 0) return '';
  const lines = annotations.map((note, i) => annotationLine(note, i + 1));
  return [annotationHeader(context), ...lines].join('\n');
}

/** Send messages for the draft: batch ON = ONE message with the full
 * numbered list; OFF = one message per note (line keeps its number). */
export function annotationMessages(
  annotations: BrowserAnnotation[],
  context: { url?: string | null; query?: string },
  batchOn: boolean,
): string[] {
  if (annotations.length === 0) return [];
  if (batchOn) return [composeAnnotationMessage(annotations, context)];
  const header = annotationHeader(context);
  return annotations.map((note, i) => `${header}\n${annotationLine(note, i + 1)}`);
}

/** Append a trimmed note; blank text adds nothing. Pick identity fields are
 * copied only when supplied, so plain notes keep the {label, text} shape. */
export function addAnnotation(
  annotations: BrowserAnnotation[],
  label: string,
  text: string,
  identity?: { selector?: string; tag?: string; elementText?: string; xPct?: number; yPct?: number },
): BrowserAnnotation[] {
  const trimmed = text.trim();
  if (!trimmed) return annotations;
  const note: BrowserAnnotation = { label, text: trimmed };
  if (identity?.selector) note.selector = identity.selector;
  if (identity?.tag) note.tag = identity.tag;
  if (identity?.elementText) note.elementText = identity.elementText;
  if (identity?.xPct != null && Number.isFinite(identity.xPct)) note.xPct = identity.xPct;
  if (identity?.yPct != null && Number.isFinite(identity.yPct)) note.yPct = identity.yPct;
  return [...annotations, note];
}
