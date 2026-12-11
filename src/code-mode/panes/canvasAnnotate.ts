// Canvas annotation message composition (pure; node-testable).

export interface AnnotationNote {
  /** Component/element label, e.g. "PieChart · div". */
  label: string;
  comment: string;
  kind: 'element' | 'area';
  /** First chars of the element's visible text, when available. */
  textPreview?: string;
  width?: number;
  height?: number;
}

export function formatCanvasAnnotationMessage(
  file: string,
  notes: readonly AnnotationNote[],
  hasScreenshot: boolean,
): string {
  const header = `Update the existing canvas file ${JSON.stringify(file)}.`;
  const shot = hasScreenshot
    ? 'A cropped screenshot of the selected element/area is attached — match the change to exactly that element.'
    : 'No screenshot could be captured; rely on the element details below.';
  if (notes.length === 1) {
    const [note] = notes;
    const lines = [
      header,
      `Annotation on ${note.label}: ${note.comment}`,
      shot,
    ];
    const details: string[] = [];
    if (note.width !== undefined && note.height !== undefined) {
      details.push(`size ${Math.round(note.width)}×${Math.round(note.height)}`);
    }
    if (note.textPreview) details.push(`text: "${note.textPreview}"`);
    if (details.length > 0) lines.push(`Element details: ${details.join(' · ')}`);
    lines.push('Keep the same canvas file and path; edit only the annotated element and its immediate layout.');
    return lines.join('\n');
  }
  const lines = [
    header,
    `${notes.length} annotations to apply together (Batch edits):`,
    ...notes.map((note, i) => `${i + 1}. ${note.label}: ${note.comment}`),
    shot,
    'Keep the same canvas file and path; apply every numbered annotation.',
  ];
  return lines.join('\n');
}

export interface TargetRect { left: number; top: number; width: number; height: number }

/** Component label for an element ("PieChart · div" style). */
export function labelForElement(el: Element): string {
  const component = el.getAttribute('data-canvas-component');
  if (component) return `${component} · ${el.tagName.toLowerCase()}`;
  const block = el.getAttribute('data-canvas-block');
  if (block) return `${block.split(':')[0]} · ${el.tagName.toLowerCase()}`;
  return el.tagName.toLowerCase();
}

/** Deepest meaningful annotation target at/above a node. */
export function pickCanvasTarget(node: Node | null): HTMLElement | null {
  const el = node instanceof Element ? node : node?.parentElement;
  if (!el) return null;
  const marked = el.closest<HTMLElement>('[data-canvas-component],[data-canvas-block]');
  if (marked) return marked;
  return el.closest<HTMLElement>('section,article,li,tr,td,figure,div');
}

/** Element rect relative to the preview content box. */
export function relRect(el: HTMLElement, content: HTMLElement): TargetRect {
  const r = el.getBoundingClientRect();
  const c = content.getBoundingClientRect();
  return {
    left: r.left - c.left + content.scrollLeft,
    top: r.top - c.top + content.scrollTop,
    width: r.width,
    height: r.height,
  };
}

export function elementTextPreview(el: HTMLElement): string | undefined {
  const text = (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 200) : undefined;
}

/** Slug for a screenshot filename from a label like "PieChart · div". */
export function annotationFileSlug(label: string): string {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'element';
}
