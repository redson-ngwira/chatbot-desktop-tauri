type Cell = string | number | boolean | null;

export type CanvasBlock =
  | { type: 'text'; title?: string; text: string }
  | { type: 'stat'; title: string; value: string | number }
  | { type: 'table'; title?: string; columns: string[]; rows: Cell[][] }
  | { type: 'bar' | 'line'; title?: string; labels: string[]; values: number[] };

export interface CanvasDocument { title: string; blocks: CanvasBlock[] }

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object.');
  return value as Record<string, unknown>;
}

function text(value: unknown, length: number): string {
  if (typeof value !== 'string' || value.length > length) throw new Error(`Expected text up to ${length} characters.`);
  return value;
}

function list(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > limit) {
    throw new Error(`Expected between 1 and ${limit} items.`);
  }
  return value;
}

function cell(value: unknown): Cell {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return text(value, 1_200);
}

function block(value: unknown): CanvasBlock {
  const input = object(value);
  const title = input.title === undefined ? undefined : text(input.title, 120);
  switch (input.type) {
    case 'text': return { type: 'text', title, text: text(input.text, 8_000) };
    case 'stat': {
      const value = typeof input.value === 'number' && Number.isFinite(input.value)
        ? input.value : text(input.value, 120);
      if (!title) throw new Error('A stat needs a title.');
      return { type: 'stat', title, value };
    }
    case 'table': {
      const columns = list(input.columns, 20).map((value) => text(value, 120));
      const rows = list(input.rows, 300).map((row) => {
        if (!Array.isArray(row) || row.length !== columns.length) throw new Error('Each row needs one cell per column.');
        return row.map(cell);
      });
      return { type: 'table', title, columns, rows };
    }
    case 'bar':
    case 'line': {
      const labels = list(input.labels, 100).map((value) => text(value, 120));
      const values = list(input.values, 100).map((value) => {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e15) {
          throw new Error('Chart values must be finite numbers between zero and 10¹⁵.');
        }
        return value;
      });
      if (labels.length !== values.length) throw new Error('Charts need one value per label.');
      return { type: input.type, title, labels, values };
    }
    default: throw new Error('Choose a text, stat, table, bar, or line block.');
  }
}

export function parseCanvasDocument(source: string): CanvasDocument {
  const document = object(JSON.parse(source));
  if (document.version !== 1) throw new Error('Expected a version 1 canvas document.');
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
