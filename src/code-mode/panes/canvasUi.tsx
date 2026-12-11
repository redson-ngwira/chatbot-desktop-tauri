// First-party components for canvas documents, including interactive tables.

import { useState, type ReactNode } from 'react';
import { filterRows, sortRows, type CanvasRow } from './canvasData.ts';
import { BORDER, Card, FAINT, MUTED, SURFACE, TONES } from './canvasUiCore.tsx';
import type { HunkLine } from './paneModel.ts';

export { Box, Card, Row, Stack, CANVAS_PALETTE } from './canvasUiCore.tsx';
export type { CardProps, StackProps } from './canvasUiCore.tsx';
export {
  BarChart, DonutChart, LineChart, PieChart,
} from './canvasUiCharts.tsx';
export type {
  BarChartProps, BarSeries, DonutChartProps, DonutSlice, LineChartProps, LineChartSeries, LineSeries,
} from './canvasUiCharts.tsx';
export type { CanvasRow };


// ---- stat / KPI ----

export interface StatProps { label: string; value: ReactNode; tone?: string; delta?: string }
export function Stat({ label, value, tone = 'dark', delta }: StatProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
      <span style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2, color: TONES[tone] ?? tone }}>{value}</span>
      <span style={{ fontSize: 12, color: MUTED }}>{label}{delta ? ` · ${delta}` : ''}</span>
    </div>
  );
}
export const KPI = Stat;

// ---- table (basic filter + sort) ----

export interface TableColumn { key: string; label: string; align?: 'left' | 'right' | 'center' }
export interface TableProps { title?: string; source?: string; columns: readonly TableColumn[]; rows: readonly CanvasRow[] }

export function Table({ title, source, columns, rows }: TableProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const filtered = filterRows(rows, query);
  const visible = sort ? sortRows(filtered, sort.key, sort.dir) : filtered;
  const body = (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter…" aria-label="Filter table rows"
          style={{ font: 'inherit', fontSize: 12, padding: '4px 10px', borderRadius: 999, border: BORDER, background: SURFACE, color: 'inherit' }} />
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  style={{ textAlign: c.align ?? 'left', padding: '5px 8px', borderBottom: BORDER, color: MUTED, fontWeight: 500 }}>
                  <button type="button"
                    onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: 'asc' }))}
                    style={{ font: 'inherit', color: 'inherit', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
                    {c.label}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, ri) => (
              <tr key={ri}>
                {columns.map((c) => (
                  <td key={c.key} style={{ textAlign: c.align ?? 'left', padding: '5px 8px', borderBottom: '1px solid var(--cvp-border, #e6e6e3)', fontVariantNumeric: 'tabular-nums' }}>
                    {row[c.key] == null ? '' : String(row[c.key])}
                  </td>
                ))}
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length} style={{ padding: '8px', color: MUTED }}>No rows match.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
  return title || source ? <Card title={title} source={source}>{body}</Card> : <div>{body}</div>;
}

// ---- todo list ----

export interface TodoItem { label?: string; text?: string; title?: string; done?: boolean; completed?: boolean; checked?: boolean }
export interface TodoListProps { title?: string; source?: string; items: readonly (TodoItem | string)[] }

export function TodoList({ title, source, items }: TodoListProps) {
  const normalized = items.map((it) =>
    typeof it === 'string' ? { label: it, done: false } : { label: it.label ?? it.text ?? it.title ?? '', done: it.done ?? it.completed ?? it.checked ?? false });
  const [done, setDone] = useState<boolean[]>(() => normalized.map((i) => i.done));
  const body = (
    <>
      <div style={{ fontSize: 11.5, color: MUTED, marginBottom: 6 }}>{done.filter(Boolean).length} of {normalized.length} done</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {normalized.map((it, i) => (
          <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={done[i] ?? false}
              onChange={() => setDone((d) => d.map((v, j) => (j === i ? !v : v)))} aria-label={it.label} />
            <span style={{ textDecoration: done[i] ? 'line-through' : undefined, color: done[i] ? MUTED : undefined }}>{it.label}</span>
          </li>
        ))}
      </ul>
    </>
  );
  return title || source ? <Card title={title} source={source}>{body}</Card> : <div>{body}</div>;
}

// ---- diff view (loose panes HunkLine shape) ----

export interface CanvasDiffLine { kind?: string; text: string; oldNo?: number | null; newNo?: number | null }
export interface DiffViewProps { title?: string; source?: string; lines: readonly (CanvasDiffLine | HunkLine | string)[] }

const diffKind = (line: CanvasDiffLine | HunkLine | string): 'add' | 'del' | 'ctx' => {
  if (typeof line === 'string') return line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'ctx';
  return line.kind === 'add' || line.kind === '+' ? 'add' : line.kind === 'del' || line.kind === '-' ? 'del' : 'ctx';
};

export function DiffView({ title, source, lines }: DiffViewProps) {
  const adds = lines.filter((l) => diffKind(l) === 'add').length;
  const dels = lines.filter((l) => diffKind(l) === 'del').length;
  const body = (
    <>
      <div style={{ fontSize: 11.5, marginBottom: 6 }}>
        <span style={{ color: '#149a6c' }}>+{adds}</span>{' '}
        <span style={{ color: '#e5484d' }}>−{dels}</span>
      </div>
      <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, lineHeight: 1.55, overflowX: 'auto' }}>
        {lines.map((line, i) => {
          const kind = diffKind(line);
          const text = typeof line === 'string' ? line.slice(1) : line.text;
          const sign = kind === 'add' ? '+' : kind === 'del' ? '−' : ' ';
          const bg = kind === 'add' ? 'rgba(20,154,108,.13)' : kind === 'del' ? 'rgba(229,72,77,.12)' : undefined;
          return (
            <div key={i} style={{ display: 'flex', gap: 8, background: bg, padding: '0 6px', whiteSpace: 'pre' }}>
              <span style={{ color: FAINT, minWidth: 36, textAlign: 'right' }}>{typeof line === 'string' ? '' : (line.oldNo ?? line.newNo ?? '')}</span>
              <span style={{ color: kind === 'add' ? '#149a6c' : kind === 'del' ? '#e5484d' : FAINT }}>{sign}</span>
              <span>{text}</span>
            </div>
          );
        })}
      </div>
    </>
  );
  return title || source ? <Card title={title} source={source}>{body}</Card> : <div>{body}</div>;
}

// ---- callout ----

export interface CalloutProps { title?: string; tone?: string; children: ReactNode }
export function Callout({ title, tone = 'info', children }: CalloutProps) {
  const accent = TONES[tone] ?? tone;
  return (
    <div role="note" style={{ border: BORDER, borderLeft: `3px solid ${accent}`, borderRadius: 8, padding: '10px 12px', fontSize: 12.5 }}>
      {title ? <div style={{ fontWeight: 600, marginBottom: 2 }}>{title}</div> : null}
      <div>{children}</div>
    </div>
  );
}

export default Card;
