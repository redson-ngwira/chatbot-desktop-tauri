// Preview wire types, mirroring the Rust preview DTOs
// (`src-tauri/src/preview/{dto,report,address}.rs`) field-for-field.
// The landed host surface is pull-based (RP-F8): `code_inspect_preview`
// returns the validated report; there is no push event channel type.

/** `code_open_preview` result. */
export interface PreviewOpened {
  id: string;
  origin: string;
  address: string;
}

/** `code_control_preview` result. */
export interface PreviewControl {
  action: string;
}

/** `code_close_preview` result. */
export interface PreviewClose {
  closed: boolean;
}

/**
 * Closed caller action surface (internally tagged `kind`, camelCase
 * spellings): no variant carries a script, selector, coordinate, or
 * form data — ever.
 */
export type PreviewAction =
  | { kind: 'navigate'; address: string }
  | { kind: 'back' }
  | { kind: 'forward' }
  | { kind: 'reload' }
  | { kind: 'focus' }
  | { kind: 'viewport'; width: number; height: number }
  | { kind: 'setBounds'; x: number; y: number; width: number; height: number; visible: boolean }
  | { kind: 'clearData' }
  | { kind: 'xray'; on: boolean }
  | { kind: 'rulers'; on: boolean };

/** Logical-pixel pane rect relative to the main window client area. */
export interface PaneBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

/**
 * `code_preview_status` result: live URL/title/loading + history
 * capability. `canGoForward` is host-reported false (no probe
 * exists); the pane enables Forward after a local Back.
 */
export interface PreviewStatus {
  id: string;
  phase: 'loading' | 'loaded' | 'blocked';
  origin: string;
  url: string | null;
  address: string | null;
  title: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  historyLength: number;
  blockedReason: string | null;
  hostWidth: number | null;
  hostHeight: number | null;
  inspectionConversation?: string | null;
}

/** One overflow element as reported by the fixed probe. */
export interface PreviewOverflow {
  tag: string;
  left: number;
  right: number;
  width: number;
}

/** One retained console error entry (pull-based; errors only). */
export interface PreviewConsoleEntry {
  level: string;
  message: string;
}

/**
 * Final inspect payload: validated page fields (flattened) plus
 * host-measured window size; `sizeMismatch` names the divergence
 * diagnostic when zoom/scaling makes them differ.
 */
export interface InspectReport {
  origin: string;
  path: string;
  width: number;
  height: number;
  documentWidth: number;
  documentHeight: number;
  dpr: number;
  domReadyMs: number;
  loadMs: number;
  scanCount: number;
  overflowTotal: number;
  overflow: PreviewOverflow[];
  consoleEntries: PreviewConsoleEntry[];
  consoleTotal: number;
  consoleDropped: number;
  hostWidth: number | null;
  hostHeight: number | null;
  sizeMismatch: boolean;
}
