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
