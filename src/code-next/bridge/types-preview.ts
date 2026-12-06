/* ------------------------------------------------------------------ */
/* Preview (`preview/mod.rs`, `preview/viewport.rs`,                   */
/*  `preview/inspection.rs`)                                           */
/* ------------------------------------------------------------------ */

/** Rust `viewport::Preset` (camelCase). */
export type PreviewViewport = 'phone' | 'tablet' | 'desktop';

/** Name used by the old `useProjectPreview` hook for the same union. */
export type Viewport = PreviewViewport;

/** Rust `PreviewEvent` (internally tagged on `type`, camelCase variants). */
export type PreviewEvent =
  | { type: 'loading' }
  | { type: 'loaded'; address: string }
  | { type: 'title'; text: string }
  | { type: 'viewport'; width: number; height: number }
  | { type: 'blocked' }
  | { type: 'closed' };

/** Rust `PreviewAction` (internally tagged on `type`, camelCase variants). */
export type PreviewAction =
  | { type: 'navigate'; address: string }
  | { type: 'reload' }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'viewport'; preset: PreviewViewport }
  | { type: 'focus' };

/** Rust `OpenPreview` (camelCase), sent as the `request` argument. */
export interface OpenPreview {
  id: string;
  accountId: string;
  projectRoot: string;
  address: string;
  viewport: PreviewViewport;
}

export type PreviewOpenRequest = OpenPreview;

/** Rust `inspection::Overflow`. */
export interface PreviewOverflow {
  tag: string;
  left: number;
  right: number;
}

/** Rust `inspection::PageReport` (camelCase). */
export interface PageReport {
  origin: string;
  path: string;
  width: number;
  height: number;
  documentWidth: number;
  documentHeight: number;
  pixelRatio: number;
  scanned: number;
  truncated: boolean;
  overflow: PreviewOverflow[];
  domReadyMs: number | null;
  loadMs: number | null;
}

export type PreviewPageReport = PageReport;
