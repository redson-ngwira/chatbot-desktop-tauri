// Live `.canvas.tsx` execution: transpile one TSX file with the
// TypeScript compiler (lazy browser chunk, loaded only when a TSX
// canvas opens) and evaluate it against an allowlisted `require`
// (react, react/jsx-runtime, cursor/canvas|redchats/canvas).
// Any other import fails with a human error naming the rule —
// canvases are single files with inline data, never a module graph.
//
// Trust note: compiled canvas code runs in the webview JS context
// (like Cursor's renderer). The allowlist stops import-graph
// escapes; it is not a security sandbox against a malicious file
// the user themselves opens — same trust as their workspace code.

export type CanvasComponent = (props: Record<string, never>) => unknown;

export interface CanvasRequireMap {
  [specifier: string]: unknown;
}

interface TsModule {
  transpileModule: (code: string, opts: unknown) => {
    outputText: string;
    diagnostics?: { messageText?: { messageText?: string } | string; category?: number; start?: number }[];
  };
  ModuleKind: { CommonJS: number };
  ScriptTarget: { ES2020: number };
  JsxEmit: { ReactJSX: number };
}

/** Lazy-load the TypeScript compiler (browser chunk / node import). */
export async function loadTypeScript(): Promise<TsModule> {
  const mod = (await import('typescript')) as unknown as { default?: TsModule } & TsModule;
  return mod.default ?? mod;
}

const ALLOWED = ['react', 'react/jsx-runtime', 'cursor/canvas', 'redchats/canvas'];

function diagnosticText(
  source: string,
  diagnostics: NonNullable<ReturnType<TsModule['transpileModule']>['diagnostics']>,
): string {
  const first = diagnostics[0];
  if (!first) return 'Canvas failed to compile.';
  const msg = first.messageText;
  const text = typeof msg === 'string' ? msg : (msg?.messageText ?? 'Canvas failed to compile.');
  // Position beats a bare message: "Identifier expected" alone sends
  // the fixer on a hunt; "line 30, column 8" points at the token.
  if (typeof first.start === 'number' && first.start >= 0 && first.start <= source.length) {
    const before = source.slice(0, first.start);
    const line = before.split('\n').length;
    const column = first.start - before.lastIndexOf('\n');
    return `Canvas compile error at line ${line}, column ${column}: ${text}`;
  }
  return `Canvas compile error: ${text}`;
}

/**
 * One-line, actionable rendering of canvas load/render failures.
 * The invalid-hook-call shape is the common authoring mistake
 * (hooks at module top level) — name the fix instead of React's
 * dispatcher prose.
 */
export function friendlyCanvasError(message: string): string {
  if (/invalid hook call/i.test(message) || /hooks can only be called/i.test(message)) {
    return `${message} Hooks (useMemo, useHostTheme, useCanvasState, …) must be called inside the exported component, not at the top level of the file.`;
  }
  return message;
}

/**
 * Compile + evaluate one canvas source. `ts` is injected so node
 * tests can pass the real compiler without the browser loader.
 */
export function compileCanvasSource(
  source: string,
  requireMap: CanvasRequireMap,
  ts: TsModule,
  componentName?: string | null,
): CanvasComponent {
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowSyntheticDefaultImports: true,
    },
    fileName: 'canvas.canvas.tsx',
    reportDiagnostics: true,
  });
  if (result.diagnostics && result.diagnostics.length > 0) {
    throw new Error(diagnosticText(source, result.diagnostics));
  }
  const moduleRecord: { exports: Record<string, unknown> } = { exports: {} };
  const requireFn = (id: string): unknown => {
    if (!ALLOWED.includes(id)) {
      throw new Error(`Canvas import "${id}" is not available. Import only from 'cursor/canvas' (plus react hooks); canvases are single files with inline data.`);
    }
    if (!(id in requireMap)) {
      throw new Error(`Canvas import "${id}" could not be loaded by the host.`);
    }
    return requireMap[id];
  };
  // Canvas code is agent/user-authored workspace content opened on purpose.
  const evaluate = new Function('require', 'module', 'exports', result.outputText); // eslint-disable-line no-new-func
  evaluate(requireFn, moduleRecord, moduleRecord.exports);
  const exportsRecord = moduleRecord.exports;
  const pick = (value: unknown): CanvasComponent | undefined =>
    (typeof value === 'function' ? value as CanvasComponent : undefined);
  const component =
    pick(exportsRecord.default) ??
    (componentName ? pick(exportsRecord[componentName]) : undefined) ??
    Object.values(exportsRecord).map(pick).find((fn) => fn !== undefined);
  if (!component) {
    throw new Error('Canvas has no component to render. Default-export the top-level component (export default function Board() { ... }).');
  }
  return component;
}

const compileCache = new Map<string, CanvasComponent>();

function sourceHash(source: string): string {
  let h = 5381;
  for (let i = 0; i < source.length; i++) h = ((h << 5) + h + source.charCodeAt(i)) >>> 0;
  return `${source.length}:${h.toString(36)}`;
}

/** Cached compile for the browser path (reloads skip re-transpile). */
export async function compileCanvas(
  source: string,
  requireMap: CanvasRequireMap,
  componentName?: string | null,
): Promise<CanvasComponent> {
  const key = `${componentName ?? ''}:${sourceHash(source)}`;
  const cached = compileCache.get(key);
  if (cached) return cached;
  const ts = await loadTypeScript();
  const component = compileCanvasSource(source, requireMap, ts, componentName);
  compileCache.set(key, component);
  return component;
}

export function clearCanvasCompileCache(): void {
  compileCache.clear();
}
