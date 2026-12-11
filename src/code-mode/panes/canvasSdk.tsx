// The `cursor/canvas` SDK surface Redchats canvases import (alias
// `redchats/canvas` resolves to this module in canvasRuntime).
// Wrappers accept the Cursor prop shapes (`sdk/*.d.ts` in the
// canvas skill) AND the legacy Redchats kit shapes, normalizing to
// the first-party primitives in canvasUi*. Unsupported exotic props
// (horizontal bars, sticky headers) degrade gracefully instead of
// crashing the canvas.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  BORDER, CANVAS_PALETTE, Card as CoreCard, ChartFrame, Legend, MUTED, FAINT, TONES,
} from './canvasUiCore.tsx';
import { Stat as CoreStat } from './canvasUi.tsx';
import { fmt } from './canvasUiCore.tsx';

export const colorPalette = CANVAS_PALETTE;
export const usageColorSequence = CANVAS_PALETTE;
export const categoryPaletteLight = CANVAS_PALETTE;
export const categoryPaletteDark = CANVAS_PALETTE;

const TONE_HEX: Record<string, string> = {
  success: '#149a6c', danger: '#e5484d', warning: '#f2994a', info: '#2f6fed', neutral: '#8a8a85',
};
const toneHex = (tone?: string, color?: string) => color ?? (tone ? TONE_HEX[tone] : undefined);

export function mergeStyle(base: CSSProperties, override?: CSSProperties): CSSProperties {
  return { ...base, ...(override ?? {}) };
}

// ---- tokens / hooks ----

export const canvasTokensLight = {
  text: { primary: '#1c1c1a', secondary: '#6f6f6a', tertiary: '#9c9c94', quaternary: '#b8b8b0' },
  bg: { editor: '#ffffff', chrome: '#f5f5f2', elevated: '#ffffff' },
  fill: { primary: 'rgba(28,28,26,.08)', secondary: 'rgba(28,28,26,.05)', tertiary: 'rgba(28,28,26,.03)', quaternary: 'rgba(28,28,26,.02)' },
  stroke: { primary: 'rgba(28,28,26,.16)', secondary: 'rgba(28,28,26,.10)', tertiary: 'rgba(28,28,26,.07)' },
  accent: { primary: '#2f6fed', control: '#2f6fed' },
  diff: { insertedLine: 'rgba(20,154,108,.13)', removedLine: 'rgba(229,72,77,.12)' },
};
export const canvasTokensDark = {
  text: { primary: '#f0f0ea', secondary: '#a8a8a0', tertiary: '#7c7c74', quaternary: '#5c5c54' },
  bg: { editor: '#1c1c1c', chrome: '#242424', elevated: '#2a2a2a' },
  fill: { primary: 'rgba(240,240,234,.12)', secondary: 'rgba(240,240,234,.08)', tertiary: 'rgba(240,240,234,.05)', quaternary: 'rgba(240,240,234,.03)' },
  stroke: { primary: 'rgba(240,240,234,.22)', secondary: 'rgba(240,240,234,.14)', tertiary: 'rgba(240,240,234,.09)' },
  accent: { primary: '#6ea8ff', control: '#6ea8ff' },
  diff: { insertedLine: 'rgba(62,207,142,.16)', removedLine: 'rgba(255,123,114,.16)' },
};
export const canvasTokens = canvasTokensLight;
export const canvasPaletteLight = { foreground: '#1c1c1a', editor: '#ffffff', accent: '#2f6fed', ...canvasTokensLight.text };
export const canvasPaletteDark = { foreground: '#f0f0ea', editor: '#1c1c1c', accent: '#6ea8ff', ...canvasTokensDark.text };

export function useHostTheme() {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches : false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const tokens = dark ? canvasTokensDark : canvasTokensLight;
  return { kind: dark ? 'dark' : 'light', ...tokens, tokens, palette: dark ? canvasPaletteDark : canvasPaletteLight, category: CANVAS_PALETTE };
}

const canvasStateStore = new Map<string, unknown>();

/** Seed the store from the persisted `.canvas.data.json` sidecar. */
export function hydrateCanvasState(data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) canvasStateStore.set(key, value);
}
export function useCanvasState<T>(key: string, defaultValue: T): [T, (a: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => (canvasStateStore.has(key) ? canvasStateStore.get(key) as T : defaultValue));
  const set = (action: T | ((p: T) => T)) => {
    setValue((prev) => {
      const next = typeof action === 'function' ? (action as (p: T) => T)(prev) : action;
      canvasStateStore.set(key, next);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('redchats:canvas-state', { detail: { key, value: next } }));
      }
      return next;
    });
  };
  return [value, set];
}

export function useCanvasAction() {
  return (action: unknown) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('redchats:canvas-action', { detail: action }));
    }
  };
}

// ---- layout / typography ----

type AnyProps = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function Stack({ children, gap = 8, style }: AnyProps) {
  return <div data-canvas-component="Stack" style={{ display: 'flex', flexDirection: 'column', gap, ...style }}>{children}</div>;
}
export function Row({ children, gap = 8, align, justify, wrap, style }: AnyProps) {
  const alignMap: Record<string, string> = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' };
  return <div data-canvas-component="Row" style={{ display: 'flex', flexDirection: 'row', gap, alignItems: alignMap[align] ?? align, justifyContent: justify === 'space-between' ? 'space-between' : justify, flexWrap: wrap ? 'wrap' : undefined, ...style }}>{children}</div>;
}
export function Grid({ children, columns, gap = 12, style }: AnyProps) {
  const cols = typeof columns === 'number' ? `repeat(${Math.max(1, columns)}, minmax(0, 1fr))` : (columns ?? '1fr');
  return <div data-canvas-component="Grid" style={{ display: 'grid', gridTemplateColumns: cols, gap, ...style }}>{children}</div>;
}
export function Divider({ style }: AnyProps) {
  return <hr style={{ border: 0, borderTop: BORDER, margin: 0, ...style }} />;
}
export function Spacer() {
  return <div style={{ flex: 1 }} />;
}
export function H1({ children, style }: AnyProps) { return <h1 style={{ fontSize: 24, fontWeight: 650, margin: 0, letterSpacing: '-0.01em', ...style }}>{children}</h1>; }
export function H2({ children, style }: AnyProps) { return <h2 style={{ fontSize: 17, fontWeight: 600, margin: '4px 0 0', ...style }}>{children}</h2>; }
export function H3({ children, style }: AnyProps) { return <h3 style={{ fontSize: 14, fontWeight: 600, margin: '2px 0 0', ...style }}>{children}</h3>; }
export function Text({ children, tone, size, as, weight, italic, style }: AnyProps) {
  const color = tone === 'secondary' ? MUTED : tone === 'tertiary' || tone === 'quaternary' ? FAINT : undefined;
  const weightMap: Record<string, number> = { normal: 400, medium: 500, semibold: 600, bold: 700 };
  const Tag = (as === 'span' ? 'span' : 'div') as 'div';
  return <Tag style={{ fontSize: size === 'small' ? 12 : 13.5, lineHeight: 1.5, color, fontWeight: weightMap[weight ?? ''] ?? undefined, fontStyle: italic ? 'italic' : undefined, margin: 0, ...style }}>{children}</Tag>;
}
export function Code({ children, style }: AnyProps) {
  return <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.92em', background: 'var(--cvp-hover, #f2f2f2)', borderRadius: 4, padding: '1px 5px', ...style }}>{children}</code>;
}
export function Link({ children, href, style }: AnyProps) {
  return <a href={href} style={{ color: 'var(--cvp-info, #2f6fed)', ...style }} onClick={(e) => { e.preventDefault(); window.open(href, '_blank', 'noopener'); }}>{children}</a>;
}

// ---- surfaces / actions ----

export function Card({ children, title, source, wide, variant, collapsible, defaultOpen = true, open, onOpenChange, style }: AnyProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen !== false);
  const isOpen = open ?? internalOpen;
  const toggle = () => { const next = !isOpen; if (open === undefined) setInternalOpen(next); onOpenChange?.(next); };
  const borderless = variant === 'borderless';
  const header = title || collapsible ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500, padding: '9px 12px', borderBottom: borderless ? undefined : BORDER }}>
      {collapsible ? <button type="button" aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={toggle} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: MUTED }}>{isOpen ? '▾' : '▸'}</button> : null}
      <span>{title ?? ''}</span>
    </div>
  ) : null;
  return (
    <section data-canvas-block={title ? `Card: ${title}` : undefined}
      style={{ ...(borderless ? {} : { border: BORDER, borderRadius: 10, background: 'var(--cvp-surface, #fff)' }), flex: wide ? '2.15 1 0' : '1 1 0', minWidth: 0, overflow: 'hidden', ...style }}>
      {header}
      {isOpen ? <div style={title ? { padding: '12px 14px 6px', display: 'flex', flexDirection: 'column', minWidth: 0 } : undefined}>{children}</div> : null}
      {source ? <div style={{ fontSize: 10.5, color: FAINT, padding: '6px 12px 10px' }}>{source}</div> : null}
    </section>
  );
}
export function CardHeader({ children, trailing, style }: AnyProps) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12, fontWeight: 500, padding: '9px 12px', borderBottom: BORDER, ...style }}><span>{children}</span>{trailing}</div>;
}
export function CardBody({ children, style }: AnyProps) {
  return <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', minWidth: 0, ...style }}>{children}</div>;
}
export function Button({ children, variant, disabled, type, onClick, style }: AnyProps) {
  const base: CSSProperties = { font: 'inherit', fontSize: 12.5, fontWeight: 500, height: 26, padding: '0 12px', borderRadius: 7, cursor: disabled ? 'default' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 };
  const skin: CSSProperties = variant === 'primary'
    ? { background: 'var(--cvp-fg, #1f1f1f)', color: 'var(--cvp-surface, #fff)', border: BORDER }
    : variant === 'ghost' ? { background: 'transparent', color: 'inherit', border: '1px solid transparent' }
    : { background: 'var(--cvp-hover, #f2f2f2)', color: 'inherit', border: BORDER };
  return <button type={type ?? 'button'} disabled={disabled} onClick={onClick} style={{ ...base, ...skin, opacity: disabled ? 0.5 : undefined, ...style }}>{children}</button>;
}
export function Pill({ children, active, size, leadingContent, keyboardHint, disabled, onClick, style }: AnyProps) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag type={onClick ? 'button' : undefined} disabled={disabled} onClick={onClick}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, font: 'inherit', fontSize: size === 'sm' ? 11 : 12, padding: size === 'sm' ? '1px 7px' : '3px 10px', borderRadius: 999, cursor: onClick ? 'pointer' : 'default',
        background: active ? 'var(--cvp-active, #e7e7e7)' : 'var(--cvp-hover, #f2f2f2)', color: 'inherit', border: BORDER, ...style }}>
      {leadingContent}{children}{keyboardHint ? <span style={{ color: FAINT }}>{keyboardHint}</span> : null}
    </Tag>
  );
}
export function Callout({ children, tone, title, icon, style }: AnyProps) {
  const accent = TONE_HEX[tone ?? 'info'] ?? TONE_HEX.info;
  return (
    <div role="note" style={{ display: 'flex', gap: 8, border: BORDER, borderLeft: `3px solid ${accent}`, borderRadius: 8, padding: '10px 12px', fontSize: 12.5, ...style }}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      <div>{title ? <div style={{ fontWeight: 600, marginBottom: 2 }}>{title}</div> : null}{children}</div>
    </div>
  );
}
export function Stat({ value, label, tone, delta, style }: AnyProps) {
  return <div data-canvas-component="Stat" style={style}><CoreStat label={label} value={value} tone={tone} delta={delta} /></div>;
}
export const KPI = Stat;

export * from './canvasSdkMore.tsx';
export { Legend };
export type { CardProps } from './canvasUiCore.tsx';
