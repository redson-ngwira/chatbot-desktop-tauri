// Canvas SDK, part 2: tables, lists, forms, charts wrappers.
// Re-exported through canvasSdk.tsx (the `cursor/canvas` surface).

import { useState, type CSSProperties, type ReactNode } from 'react';
import { BORDER, CANVAS_PALETTE, Card as CoreCard, ChartFrame, FAINT, MUTED, fmt } from './canvasUiCore.tsx';
import { BarChart as CoreBar, DonutChart as CoreDonut, LineChart as CoreLine } from './canvasUiCharts.tsx';
import { DiffView as CoreDiff, Table as CoreTable, TodoList as CoreTodo } from './canvasUi.tsx';
import { computeDAGLayout } from './canvasSdkDag.ts';

export { computeDAGLayout };

const TONE_HEX: Record<string, string> = {
  success: '#149a6c', danger: '#e5484d', warning: '#f2994a', info: '#2f6fed', neutral: '#8a8a85',
};
const toneHex = (tone?: string, color?: string) => color ?? (tone ? TONE_HEX[tone] : undefined);

type AnyProps = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ---- table (Cursor headers/rows shape; legacy columns pass through) ----

export function Table(props: AnyProps) {
  if (props.columns) return <CoreTable title={props.title} source={props.source} columns={props.columns} rows={props.rows} />;
  const { title, source, headers = [], rows = [], columnAlign, emptyMessage, style } = props;
  const body = rows.length === 0 ? (
    <div style={{ padding: 12, color: MUTED, fontSize: 12.5 }}>{emptyMessage ?? 'No rows.'}</div>
  ) : (
    <div style={{ overflowX: 'auto', ...style }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
        <thead><tr>{headers.map((h: ReactNode, i: number) => (
          <th key={i} style={{ textAlign: columnAlign?.[i] ?? 'left', padding: '5px 8px', borderBottom: BORDER, color: MUTED, fontWeight: 500 }}>{h}</th>))}</tr></thead>
        <tbody>{rows.map((row: ReactNode[], ri: number) => (
          <tr key={ri}>{headers.map((_: ReactNode, ci: number) => (
            <td key={ci} style={{ textAlign: columnAlign?.[ci] ?? 'left', padding: '5px 8px', borderBottom: '1px solid var(--cvp-border, #e6e6e3)' }}>{row[ci] ?? ''}</td>))}</tr>))}</tbody>
      </table>
    </div>
  );
  return title || source ? <CoreCard title={title} source={source}>{body}</CoreCard> : <ChartFrame>{body}</ChartFrame>;
}

// ---- lists / diff / disclosure / usage ----

export function TodoList(props: AnyProps) {
  const raw = props.todos ?? props.items ?? [];
  const items = raw.map((it: AnyProps) =>
    typeof it === 'string' ? { label: it, done: false }
    : { label: it.label ?? it.content ?? it.text ?? it.title ?? '', done: it.done ?? it.completed ?? it.checked ?? it.status === 'completed' });
  return <CoreTodo title={props.title} source={props.source} items={items} />;
}
export function TodoListCard(props: AnyProps) {
  return <CoreCard title={props.title}><TodoList {...props} /></CoreCard>;
}
export function DiffView({ lines = [], title, source, path }: AnyProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const normalized: any[] = (lines as AnyProps[]).map((l) => typeof l === 'string' ? l : { ...l, kind: l.kind ?? l.type });
  return <CoreDiff title={title ?? path} source={source} lines={normalized} />;
}
export function DiffStats({ additions = 0, deletions = 0, style }: AnyProps) {
  return <span style={{ fontSize: 11.5, ...style }}><span style={{ color: '#149a6c' }}>+{additions}</span>{' '}<span style={{ color: '#e5484d' }}>−{deletions}</span></span>;
}
export function CollapsibleSection({ title, leading, count, trailing, children, defaultOpen = true, style }: AnyProps) {
  const [open, setOpen] = useState(defaultOpen !== false);
  return (
    <div style={style}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 0, padding: '4px 0', cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: 500, width: '100%' }}>
        <span aria-hidden="true" style={{ color: MUTED }}>{open ? '▾' : '▸'}</span>{leading}<span>{title}</span>
        {count != null ? <span style={{ color: FAINT, fontSize: 11.5 }}>{count}</span> : null}
        <span style={{ marginLeft: 'auto' }}>{trailing}</span>
      </button>
      {open ? <div>{children}</div> : null}
    </div>
  );
}
export function UsageBar({ segments = [], total, topLeftLabel, topRightLabel, style }: AnyProps) {
  const sum = segments.reduce((a: number, s: AnyProps) => a + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0), 0);
  const denom = Math.max(total ?? sum, sum, 1);
  return (
    <div style={style}>
      {topLeftLabel || topRightLabel ? <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: MUTED, marginBottom: 4 }}><span>{topLeftLabel}</span><span>{topRightLabel}</span></div> : null}
      <div style={{ display: 'flex', gap: 2, height: 8 }}>
        {segments.map((s: AnyProps, i: number) => (
          <span key={s.id ?? i} title={s.id} style={{ width: `${(Math.max(0, s.value || 0) / denom) * 100}%`, background: toneHex(s.tone, s.color) ?? CANVAS_PALETTE[i % CANVAS_PALETTE.length], borderRadius: 4 }} />))}
        {total != null && total > sum ? <span style={{ flex: 1, background: 'var(--cvp-hover, #eee)', borderRadius: 4 }} /> : null}
      </div>
    </div>
  );
}
export function Swatch({ color, style }: AnyProps) {
  return <span aria-hidden="true" style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 4, background: toneHex(color) ?? String(color ?? CANVAS_PALETTE[0]), ...style }} />;
}

// ---- form controls ----

const inputStyle: CSSProperties = { font: 'inherit', fontSize: 12.5, padding: '5px 9px', borderRadius: 7, border: BORDER, background: 'var(--cvp-surface, #fff)', color: 'inherit' };
export function TextInput({ value, placeholder, onChange, onValueChange, disabled, style, ...rest }: AnyProps) {
  return <input {...rest} value={value ?? ''} placeholder={placeholder} disabled={disabled} aria-label={rest['aria-label'] ?? placeholder}
    onChange={(e) => { onChange?.(e); onValueChange?.(e.target.value); }} style={{ ...inputStyle, ...style }} />;
}
export function TextArea({ value, placeholder, onChange, onValueChange, disabled, rows, style }: AnyProps) {
  return <textarea value={value ?? ''} placeholder={placeholder} disabled={disabled} rows={rows ?? 3} aria-label={placeholder}
    onChange={(e) => { onChange?.(e); onValueChange?.(e.target.value); }} style={{ ...inputStyle, width: '100%', resize: 'vertical', ...style }} />;
}
export function Select({ options = [], value, onChange, onValueChange, disabled, style }: AnyProps) {
  return (
    <select value={value ?? ''} disabled={disabled} aria-label="Select"
      onChange={(e) => { onChange?.(e); onValueChange?.(e.target.value); }} style={{ ...inputStyle, ...style }}>
      {(options as AnyProps[]).map((o, i) => {
        const opt = typeof o === 'string' ? { label: o, value: o } : o;
        return <option key={`${opt.value}-${i}`} value={opt.value}>{opt.label}</option>;
      })}
    </select>
  );
}
export function Checkbox({ checked, onChange, onCheckedChange, label, disabled, style }: AnyProps) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, ...style }}>
      <input type="checkbox" checked={!!checked} disabled={disabled}
        onChange={(e) => { onChange?.(e); onCheckedChange?.(e.target.checked); }} />{label}
    </label>
  );
}
export function Toggle({ checked, onChange, onCheckedChange, label, disabled, style }: AnyProps) {
  return <Checkbox checked={checked} disabled={disabled} label={label} style={style}
    onChange={onChange} onCheckedChange={onCheckedChange} />;
}
export function IconButton({ icon, label, title: titleProp, onClick, disabled, children, style }: AnyProps) {
  const aria = label ?? titleProp ?? 'Action';
  return <button type="button" aria-label={aria} title={aria} disabled={disabled} onClick={onClick}
    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, borderRadius: 7, border: BORDER, background: 'transparent', color: 'inherit', cursor: 'pointer', ...style }}>{icon ?? children}</button>;
}

// ---- charts (Cursor categories/series shapes + legacy labels/values) ----

function normSeries(series: AnyProps[] = []) {
  return series.map((s) => ({
    label: s.name ?? s.label,
    values: (s.data ?? s.values ?? []) as readonly number[],
    color: toneHex(s.tone, s.color),
  }));
}
function refLine(props: AnyProps) {
  const ref = props.referenceLines?.[0];
  return { slo: props.slo ?? ref?.value, sloLabel: props.sloLabel ?? ref?.label ?? 'SLO' };
}
function fmtWith(props: AnyProps) {
  if (props.formatValue) return props.formatValue;
  if (!props.valuePrefix && !props.valueSuffix) return fmt;
  return (v: number) => `${props.valuePrefix ?? ''}${fmt(v)}${props.valueSuffix ?? ''}`;
}

export function BarChart(props: AnyProps) {
  const { slo, sloLabel } = refLine(props);
  return (
    <div data-canvas-component="BarChart" style={props.style}>
      <CoreBar title={props.title} source={props.source} labels={props.categories ?? props.labels ?? []}
        series={normSeries(props.series)} maxValue={props.maxValue ?? props.yMax} slo={slo} sloLabel={sloLabel}
        formatValue={fmtWith(props)} stacked={props.stacked} normalized={props.normalized} />
    </div>
  );
}
export function LineChart(props: AnyProps) {
  return (
    <div data-canvas-component="LineChart" style={props.style}>
      <CoreLine title={props.title} source={props.source} labels={props.categories ?? props.labels}
        series={normSeries(props.series)} maxValue={props.maxValue ?? props.yMax} formatValue={fmtWith(props)}
        referenceLines={props.referenceLines} />
    </div>
  );
}
export function PieChart(props: AnyProps) {
  const total = (props.data ?? []).reduce((a: number, d: AnyProps) => a + Math.max(0, d.value ?? d.pct ?? 0), 0);
  return (
    <div data-canvas-component="PieChart" style={props.style}>
      <CoreDonut title={props.title} source={props.source}
        data={(props.data ?? []).map((d: AnyProps) => ({ label: d.label, value: d.value, pct: d.pct, color: toneHex(d.tone, d.color) }))}
        centerValue={props.centerValue ?? (props.donut === false ? '' : undefined)}
        centerLabel={props.centerLabel ?? (props.donut === false ? '' : (total > 0 ? 'Total' : undefined))} />
    </div>
  );
}
