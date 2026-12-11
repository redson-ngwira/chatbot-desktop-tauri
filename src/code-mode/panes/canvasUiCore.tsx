// Canvas kit core (W5, split from canvasUi.tsx for the size ratchet):
// shared tokens/styles, Card/Box/Stack/Row layout, chart chrome.
// Re-exported through canvasUi.tsx — the shim namespace canvases import.

import type { CSSProperties, ReactNode } from 'react';

export const BORDER = '1px solid var(--cvp-border, #e6e6e3)';
export const MUTED = 'var(--cvp-muted, #6f6f6a)';
export const FAINT = 'var(--cvp-faint, #8a8a85)';
export const SURFACE = 'var(--cvp-surface, #ffffff)';
export const CANVAS_PALETTE = ['#149a6c', '#6aa9d8', '#f2994a', '#7a68c8', '#2f6fed', '#e5484d'] as const;
export const TONES: Record<string, string> = {
  green: '#149a6c', teal: '#149a6c', blue: '#6aa9d8', purple: '#7a68c8',
  orange: '#f2994a', red: '#e5484d', dark: 'inherit',
  // Cursor SDK tone vocabulary (Stat/series tones).
  success: '#149a6c', danger: '#e5484d', warning: '#f2994a', info: '#2f6fed', neutral: '#8a8a85',
};
export const colorFor = (extra: string | undefined, i: number) =>
  extra ?? CANVAS_PALETTE[i % CANVAS_PALETTE.length] ?? CANVAS_PALETTE[0];
export const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));

// ---- layout / boxes ----

export interface CardProps { title?: string; source?: string; wide?: boolean; children?: ReactNode }

export function Card({ title, source, wide, children }: CardProps) {
  return (
    <section data-canvas-component="Card" data-canvas-block={title ? `Card: ${title}` : undefined} style={{ ...cardStyle, ...(wide ? { flex: '2.15 1 0' } : {}) }}>
      {title ? <div style={cardHeadStyle}>{title}</div> : null}
      <div style={cardMainStyle}>{children}</div>
      {source ? <div style={sourceStyle}>{source}</div> : null}
    </section>
  );
}
export const Box = Card;

const cardStyle: CSSProperties = {
  flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column',
  border: BORDER, borderRadius: 10, background: SURFACE, overflow: 'hidden',
};
const cardHeadStyle: CSSProperties = { fontSize: 12, fontWeight: 500, padding: '9px 12px', borderBottom: BORDER };
const cardMainStyle: CSSProperties = { flex: 1, padding: '12px 14px 6px', display: 'flex', flexDirection: 'column', minWidth: 0 };
const sourceStyle: CSSProperties = { fontSize: 10.5, color: FAINT, padding: '6px 12px 10px' };

export interface StackProps { children?: ReactNode; gap?: number; align?: string; justify?: string; wrap?: boolean }
export function Stack({ children, gap = 8, align, justify }: StackProps) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap, alignItems: align, justifyContent: justify }}>{children}</div>;
}
export function Row({ children, gap = 8, align, justify, wrap }: StackProps) {
  return <div style={{ display: 'flex', flexDirection: 'row', gap, alignItems: align, justifyContent: justify, flexWrap: wrap ? 'wrap' : undefined }}>{children}</div>;
}

// ---- shared chart chrome ----

export interface ChartFrameProps { title?: string; source?: string; children: ReactNode; legend?: ReactNode }
export function ChartFrame({ title, source, children, legend }: ChartFrameProps) {
  const body = (<>{children}{legend}</>);
  return title || source ? <Card title={title} source={source}>{body}</Card> : <div>{body}</div>;
}

export function Legend({ items }: { items: readonly { label: string; color: string }[] }) {
  return (
    <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 4, fontSize: 11.5, color: MUTED, flexWrap: 'wrap' }}>
      {items.map((it) => (
        <span key={it.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <i style={{ width: 7, height: 7, borderRadius: '50%', background: it.color, flexShrink: 0 }} />{it.label}
        </span>
      ))}
    </div>
  );
}

export const PAD = { l: 38, r: 10, t: 10, b: 24 };
export const VB_W = 560;
export const VB_H = 200;
export const plotW = VB_W - PAD.l - PAD.r;
export const plotH = VB_H - PAD.t - PAD.b;
export const baseline = PAD.t + plotH;

