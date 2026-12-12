// Browser annotation note text composition (split from browserModel).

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

/** Element tag word for the chat card (`div`, `button`, …): the pick's
 * real tag, else the selector's first segment, else `element`. The
 * numbered-line shape (`1. div: …`) is what UserBubble parses into
 * Cursor's annotation card — every line must match it, so context
 * rides inside the note suffix instead of a header line. */
function elementTag(note: BrowserAnnotation): string {
  if (note.tag && /^[a-zA-Z][a-zA-Z0-9]*$/.test(note.tag)) return note.tag;
  const fromSelector = /^([a-zA-Z][a-zA-Z0-9]*)/.exec(note.selector ?? '')?.[1];
  if (fromSelector) return fromSelector;
  const fromLabel = /^([a-zA-Z][a-zA-Z0-9]*)/.exec(note.label)?.[1];
  return fromLabel ?? 'element';
}

const CLARIFY_SUFFIX = ' If any note is vague about what to change, inspect the page first and ask me what to change it to before editing.';

/** One numbered line: `n. tag: note — selector · url`. */
function annotationLine(note: BrowserAnnotation, number: number, clarify = false): string {
  const context: string[] = [];
  if (note.selector) context.push(note.selector);
  if (note.sourceUrl) context.push(note.sourceUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  const suffix = context.length > 0 ? ` — ${context.join(' · ')}` : '';
  return `${number}. ${elementTag(note)}: ${note.text}${clarify ? CLARIFY_SUFFIX : ''}${suffix}`;
}

/** One agent message: numbered annotation lines only (chat-card
 * compatible), first line carrying the clarify-when-vague guidance. */
export function composeAnnotationMessage(
  annotations: BrowserAnnotation[],
  _context: { url?: string | null; query?: string } = {},
): string {
  if (annotations.length === 0) return '';
  return annotations.map((note, i) => annotationLine(note, i + 1, i === 0)).join('\n');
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
  return annotations.map((note, i) => annotationLine(note, i + 1, i === 0));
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
