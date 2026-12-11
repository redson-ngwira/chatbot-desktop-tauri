// `.canvas.json` declarative documents (version 1; version 2
// accepted identically). The renderer never shows raw JSON: valid
// documents draw as typed blocks, invalid ones as one human
// validation callout. Legacy chart shape (`values`) normalizes to
// `series`; optional fields are only present when authored, so
// legacy documents keep their exact parsed shape.

type Cell = string | number | boolean | null;

export interface CanvasSeries { name?: string; values: number[]; tone?: string }
export interface CanvasRefLine { value: number; label?: string }

export type CanvasBlock =
  | { type: 'text'; title?: string; text: string; source?: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'divider' }
  | { type: 'callout'; tone?: string; title?: string; text: string }
  | { type: 'stat'; title: string; value: string | number; delta?: string; tone?: string }
  | { type: 'stats'; title?: string; items: { label: string; value: string | number; delta?: string; tone?: string }[] }
  | { type: 'table'; title?: string; source?: string; columns: string[]; rows: Cell[][]; align?: string[] }
  | { type: 'bar' | 'line' | 'area'; title?: string; unit?: string; source?: string; labels: string[]; series: CanvasSeries[]; referenceLines?: CanvasRefLine[] }
  | { type: 'donut'; title?: string; source?: string; data: { label: string; value: number; tone?: string }[]; centerLabel?: string; centerValue?: string }
  | { type: 'list'; title?: string; source?: string; ordered?: boolean; items: string[] }
  | { type: 'todo'; title?: string; items: { label: string; done: boolean }[] };

export interface CanvasDocument { title: string; blocks: CanvasBlock[] }

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.');
  return value as Record<string, unknown>;
}

function text(value: unknown, length: number): string {
  if (typeof value !== 'string' || value.length > length) throw new Error(`Expected text up to ${length} characters.`);
  return value;
}

function optText(value: unknown, length: number): string | undefined {
  return value === undefined ? undefined : text(value, length);
}

function list(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > limit) {
    throw new Error(`Expected between 1 and ${limit} items.`);
  }
  return value;
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e15) {
    throw new Error('Chart values must be finite numbers between zero and 10¹⁵.');
  }
  return value;
}

function cell(value: unknown): Cell {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return text(value, 1_200);
}

function chartSeries(input: Record<string, unknown>, labelsLength: number): CanvasSeries[] {
  if (input.series !== undefined) {
    return list(input.series, 4).map((entry, index) => {
      const s = object(entry);
      const values = list(s.values ?? s.data, 100).map(number);
      if (values.length !== labelsLength) throw new Error('Charts need one value per label.');
      const name = optText(s.name ?? s.label, 120) ?? (index > 0 ? `Series ${index + 1}` : undefined);
      const tone = optText(s.tone ?? s.color, 40);
      return { ...(name !== undefined ? { name } : {}), values, ...(tone !== undefined ? { tone } : {}) };
    });
  }
  const values = list(input.values, 100).map(number);
  if (values.length !== labelsLength) throw new Error('Charts need one value per label.');
  return [{ values }];
}

function referenceLines(input: Record<string, unknown>): CanvasRefLine[] | undefined {
  if (input.referenceLines !== undefined) {
    return list(input.referenceLines, 4).map((entry) => {
      const r = object(entry);
      const label = optText(r.label, 120);
      return { value: number(r.value), ...(label !== undefined ? { label } : {}) };
    });
  }
  if (typeof input.slo === 'number') {
    const label = optText(input.sloLabel, 120) ?? 'SLO';
    return [{ value: number(input.slo), label }];
  }
  return undefined;
}

function statValue(input: Record<string, unknown>): string | number {
  return typeof input.value === 'number' && Number.isFinite(input.value)
    ? input.value : text(input.value, 120);
}

function block(value: unknown): CanvasBlock {
  const input = object(value);
  const title = input.title === undefined ? undefined : text(input.title, 120);
  switch (input.type) {
    case 'text': {
      const source = optText(input.source, 200);
      return { type: 'text', ...(title !== undefined ? { title } : {}), text: text(input.text, 8_000), ...(source !== undefined ? { source } : {}) };
    }
    case 'heading': {
      const headingText = text(input.text ?? input.title, 200).trim();
      if (!headingText) throw new Error('A heading needs text.');
      const level = input.level === 1 || input.level === 2 || input.level === 3 ? input.level : 2;
      return { type: 'heading', level, text: headingText };
    }
    case 'divider': return { type: 'divider' };
    case 'callout': {
      const tone = optText(input.tone, 40);
      return {
        type: 'callout', ...(tone !== undefined ? { tone } : {}),
        ...(title !== undefined ? { title } : {}), text: text(input.text, 4_000),
      };
    }
    case 'stat': {
      const label = optText(input.label, 120);
      const name = title ?? label;
      if (!name) throw new Error('A stat needs a title.');
      const delta = optText(input.delta, 120);
      const tone = optText(input.tone, 40);
      return {
        type: 'stat', title: name, value: statValue(input),
        ...(delta !== undefined ? { delta } : {}), ...(tone !== undefined ? { tone } : {}),
      };
    }
    case 'stats': {
      const items = list(input.items, 8).map((entry) => {
        const s = object(entry);
        const label = text(s.label ?? s.title, 120);
        if (!label) throw new Error('A stat needs a label.');
        const delta = optText(s.delta, 120);
        const tone = optText(s.tone, 40);
        return { label, value: statValue(s), ...(delta !== undefined ? { delta } : {}), ...(tone !== undefined ? { tone } : {}) };
      });
      return { type: 'stats', ...(title !== undefined ? { title } : {}), items };
    }
    case 'table': {
      const columns = list(input.columns, 20).map((v) => text(v, 120));
      const rows = list(input.rows, 300).map((row) => {
        if (!Array.isArray(row) || row.length !== columns.length) throw new Error('Each row needs one cell per column.');
        return row.map(cell);
      });
      const align = input.align === undefined ? undefined
        : list(input.align, 20).map((v) => {
            const a = text(v, 10);
            if (!['left', 'right', 'center'].includes(a)) throw new Error('Table alignment must be left, right, or center.');
            return a;
          });
      const source = optText(input.source, 200);
      return {
        type: 'table', title, columns, rows,
        ...(source !== undefined ? { source } : {}), ...(align !== undefined ? { align } : {}),
      };
    }
    case 'bar':
    case 'line':
    case 'area': {
      const labels = list(input.labels, 100).map((v) => text(v, 120));
      const unit = optText(input.unit, 40);
      const source = optText(input.source, 200);
      const refs = referenceLines(input);
      return {
        type: input.type, ...(title !== undefined ? { title } : {}),
        ...(unit !== undefined ? { unit } : {}), ...(source !== undefined ? { source } : {}),
        labels, series: chartSeries(input, labels.length),
        ...(refs !== undefined ? { referenceLines: refs } : {}),
      };
    }
    case 'donut': {
      const data = list(input.data, 12).map((entry) => {
        const d = object(entry);
        const label = text(d.label, 120);
        const tone = optText(d.tone ?? d.color, 40);
        return { label, value: number(d.value ?? d.pct), ...(tone !== undefined ? { tone } : {}) };
      });
      const centerLabel = optText(input.centerLabel, 60);
      const centerValue = optText(input.centerValue, 60);
      const source = optText(input.source, 200);
      return {
        type: 'donut', ...(title !== undefined ? { title } : {}),
        ...(source !== undefined ? { source } : {}), data,
        ...(centerLabel !== undefined ? { centerLabel } : {}),
        ...(centerValue !== undefined ? { centerValue } : {}),
      };
    }
    case 'list': {
      const source = optText(input.source, 200);
      return {
        type: 'list', ...(title !== undefined ? { title } : {}),
        ...(source !== undefined ? { source } : {}),
        ...(input.ordered === true ? { ordered: true } : {}),
        items: list(input.items, 100).map((v) => text(v, 1_200)),
      };
    }
    case 'todo': {
      const items = list(input.items, 100).map((entry) => {
        const it = object(entry);
        return { label: text(it.label ?? it.text ?? it.title, 1_200), done: it.done === true || it.completed === true };
      });
      return { type: 'todo', ...(title !== undefined ? { title } : {}), items };
    }
    default:
      throw new Error('Choose a text, heading, divider, callout, stat, stats, table, bar, line, area, donut, list, or todo block.');
  }
}

export function parseCanvasDocument(source: string): CanvasDocument {
  const document = object(JSON.parse(source));
  if (document.version !== 1 && document.version !== 2) throw new Error('Expected a version 1 canvas document.');
  const title = text(document.title, 120).trim();
  if (!title) throw new Error('Canvas needs a title.');
  const blocks = list(document.blocks, 24).map((value, index) => {
    try {
      return block(value);
    } catch (error) {
      throw new Error(`Block ${index + 1}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  return { title, blocks };
}
