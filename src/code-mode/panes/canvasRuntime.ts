// Canvas execution runtime (W5): transform `.canvas.tsx` source to
// executable CommonJS, run it against the first-party kit
// (canvasUi.tsx) via a shimmed `require`. Pure core (transpiler
// injected), node-tested; canvasHost.ts supplies the browser
// transpiler lazily.
//
// Transpiler evidence: esbuild 0.28.2 exists only transitively via
// vite and is the Node build (spawns a native service process) —
// `transformSync` cannot run in the Tauri webview; esbuild-wasm is
// NOT installed (adding it needs coordinator approval). The existing
// pure-JS transpiler that runs in Node and webview is TypeScript
// 5.9.3 (`transpileModule`, lazy chunk) — the browser path uses it;
// Node tests also prove this core with esbuild transformSync (cjs).
//
// Limits: `new Function` execution, not sandboxed (trusted local
// artifacts; sandboxed iframe is follow-up). Packaged Tauri CSP
// (`script-src 'self'`) blocks `new Function` — mapped to a typed
// error + source view, pending a coordinator CSP decision. Network
// APIs are refused (UNSUPPORTED_PATTERNS).

/** Import specifiers shimmed to the first-party canvas kit. */
export const CANVAS_KIT_SPECIFIERS: readonly string[] = [
  'cursor/canvas',
  '@cursor/canvas',
  'cursor/canvas/react',
  '@cursor/canvas/react',
];

export type CanvasRuntimeErrorKind =
  | 'syntax'
  | 'transform-failed'
  | 'unsupported-api'
  | 'unsupported-import'
  | 'execution-failed'
  | 'no-component'
  | 'unavailable';

export interface CanvasRuntimeError {
  kind: CanvasRuntimeErrorKind;
  message: string;
}

/** Thrown by transpilers to tag a failure with a runtime error kind. */
export class CanvasTransformFailure extends Error {
  readonly kind: CanvasRuntimeErrorKind;
  constructor(kind: CanvasRuntimeErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = 'CanvasTransformFailure';
  }
}

export type CanvasTranspiler = (source: string) => string;

export type CanvasTransformResult =
  | { ok: true; code: string; hash: string; fromCache: boolean }
  | { ok: false; error: CanvasRuntimeError };

export type CanvasComponentFn = (props: Record<string, unknown>) => unknown;

export type CanvasExecuteResult =
  | { ok: true; component: CanvasComponentFn; exports: Record<string, unknown> }
  | { ok: false; error: CanvasRuntimeError };

export interface CanvasExecutionDeps {
  /** First-party kit namespace (canvasUi.tsx exports). */
  kit: Record<string, unknown>;
  /** Real React module (hooks in canvases use the host renderer). */
  react: unknown;
  /** Real react/jsx-runtime module (automatic JSX runtime). */
  jsxRuntime: unknown;
  /** Preferred named export when there is no default export. */
  componentName?: string | null;
}

// Best-effort refusal of network/dynamic-code APIs: canvases are
// self-contained inline-data artifacts; anything needing the network
// or a data hook must fail loudly, not silently hit the host.
const UNSUPPORTED_PATTERNS: readonly { label: string; pattern: RegExp }[] = [
  { label: 'fetch()', pattern: /\bfetch\s*\(/ },
  { label: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
  { label: 'WebSocket', pattern: /\bWebSocket\b/ },
  { label: 'EventSource', pattern: /\bEventSource\b/ },
  { label: 'eval()', pattern: /\beval\s*\(/ },
  { label: 'new Function()', pattern: /\bnew\s+Function\s*\(/ },
  { label: 'dynamic import()', pattern: /\bimport\s*\(/ },
];

/** FNV-1a content hash (cache key only; length-suffixed). */
export function canvasSourceHash(source: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < source.length; i += 1) {
    h ^= source.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${source.length}:${(h >>> 0).toString(16).padStart(8, '0')}`;
}

const MAX_CACHE_ENTRIES = 32;
const transformCache = new Map<string, string>();

/** Test helper: drop cached transforms (mirrors workspaceRoot resets). */
export function resetCanvasRuntimeForTest(): void {
  transformCache.clear();
}

function cacheGet(key: string): string | undefined {
  const code = transformCache.get(key);
  if (code !== undefined) {
    transformCache.delete(key);
    transformCache.set(key, code); // refresh recency
  }
  return code;
}

function cacheSet(key: string, code: string): void {
  transformCache.set(key, code);
  while (transformCache.size > MAX_CACHE_ENTRIES) {
    const oldest = transformCache.keys().next().value;
    if (oldest === undefined) break;
    transformCache.delete(oldest);
  }
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function transformCanvasSource(
  source: string,
  transpile: CanvasTranspiler,
  opts: { transpilerId?: string } = {},
): CanvasTransformResult {
  if (!source.trim()) {
    return { ok: false, error: { kind: 'transform-failed', message: 'Canvas source is empty.' } };
  }
  for (const { label, pattern } of UNSUPPORTED_PATTERNS) {
    if (pattern.test(source)) {
      return {
        ok: false,
        error: {
          kind: 'unsupported-api',
          message: `Canvas uses ${label}, which canvases do not support (inline data only; no network or data hooks).`,
        },
      };
    }
  }
  const hash = canvasSourceHash(source);
  const key = `${opts.transpilerId ?? 'custom'}:${hash}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return { ok: true, code: cached, hash, fromCache: true };
  let code: string;
  try {
    code = transpile(source);
  } catch (e) {
    if (e instanceof CanvasTransformFailure) return { ok: false, error: { kind: e.kind, message: e.message } };
    return { ok: false, error: { kind: 'transform-failed', message: messageOf(e) } };
  }
  if (!code.trim()) {
    return { ok: false, error: { kind: 'transform-failed', message: 'Transpiler produced no output.' } };
  }
  if (/^\s*import\s+[\w*{]/.test(code) || /^\s*export\s+(default\s+)?[\w*{]/.test(code)) {
    return {
      ok: false,
      error: {
        kind: 'transform-failed',
        message: 'Transpiler left ESM import/export statements; canvases need CommonJS output for the shim require.',
      },
    };
  }
  cacheSet(key, code);
  return { ok: true, code, hash, fromCache: false };
}

/** Minimal structural typing for the case-sensitive TS enum surface we use. */
export interface TypeScriptLike {
  transpileModule: (
    source: string,
    opts: { compilerOptions: Record<string, unknown>; reportDiagnostics: boolean },
  ) => {
    outputText: string;
    diagnostics?: readonly { category: number; code: number; messageText: string | { messageText: string } }[];
  };
  ModuleKind: { CommonJS: unknown };
  ScriptTarget: { ES2022: unknown };
  JsxEmit: { ReactJSX: unknown };
  DiagnosticCategory: { Error: number };
}

/** Build a CJS transpiler on an already-loaded TypeScript module. */
export function createTypeScriptTranspiler(ts: TypeScriptLike): CanvasTranspiler {
  return (source) => {
    const out = ts.transpileModule(source, {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
      reportDiagnostics: true,
    });
    const errors = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
    if (errors.length > 0) {
      const text = errors
        .map((d) => `TS${d.code}: ${typeof d.messageText === 'string' ? d.messageText : d.messageText.messageText}`)
        .join('; ');
      throw new CanvasTransformFailure('syntax', text);
    }
    return out.outputText;
  };
}

/** Lazy-load TypeScript (webview code-split chunk; Node: package). */
export async function loadTypeScriptTranspiler(): Promise<CanvasTranspiler> {
  const mod = (await import('typescript')) as unknown as { default?: TypeScriptLike } & TypeScriptLike;
  const ts = mod.default ?? mod;
  return createTypeScriptTranspiler(ts);
}

/** Browser/dev transform path: lazy TypeScript + shared cache. */
export async function transformCanvasSourceWithTypeScript(
  source: string,
): Promise<CanvasTransformResult> {
  let transpile: CanvasTranspiler;
  try {
    transpile = await loadTypeScriptTranspiler();
  } catch (e) {
    return {
      ok: false,
      error: { kind: 'unavailable', message: `Canvas transpiler unavailable: ${messageOf(e)}` },
    };
  }
  return transformCanvasSource(source, transpile, { transpilerId: 'typescript' });
}

/** Shim `require` for transpiled canvas CommonJS. */
export function createCanvasRequire(deps: CanvasExecutionDeps): (specifier: string) => unknown {
  return (specifier: string) => {
    if (CANVAS_KIT_SPECIFIERS.includes(specifier)) return deps.kit;
    if (specifier === 'react') return deps.react;
    if (specifier === 'react/jsx-runtime' || specifier === 'react/jsx-dev-runtime') {
      return deps.jsxRuntime;
    }
    throw new CanvasTransformFailure(
      'unsupported-import',
      `Canvas import "${specifier}" is not supported. Supported: ${CANVAS_KIT_SPECIFIERS.join(', ')}, react.`,
    );
  };
}

const CSP_HINT =
  ' Blocked by the app Content Security Policy (script-src lacks \'unsafe-eval\') — packaged-app execution needs a coordinator CSP decision; showing source instead.';

export function executeCanvasCode(code: string, deps: CanvasExecutionDeps): CanvasExecuteResult {
  const exportsObj: Record<string, unknown> = {};
  const moduleObj = { exports: exportsObj };
  try {
    const run = new Function('require', 'exports', 'module', code) as (
      requireFn: (specifier: string) => unknown,
      exp: Record<string, unknown>,
      mod: { exports: Record<string, unknown> },
    ) => void;
    run(createCanvasRequire(deps), exportsObj, moduleObj);
  } catch (e) {
    if (e instanceof CanvasTransformFailure) {
      return { ok: false, error: { kind: e.kind, message: e.message } };
    }
    const message = messageOf(e);
    const csp = /Content Security Policy|unsafe-eval|Refused to evaluate/i.test(message);
    return {
      ok: false,
      error: {
        kind: 'execution-failed',
        message: csp ? message + CSP_HINT : message,
      },
    };
  }
  const resolved = { ...(moduleObj.exports as Record<string, unknown>), ...exportsObj };
  const fnExports = Object.entries(resolved).filter(([, v]) => typeof v === 'function');
  const pick = (name: string): CanvasComponentFn | undefined => {
    const v = resolved[name];
    return typeof v === 'function' ? (v as CanvasComponentFn) : undefined;
  };
  const component =
    pick('default') ??
    (deps.componentName ? pick(deps.componentName) : undefined) ??
    (fnExports.length === 1 ? (fnExports[0]?.[1] as CanvasComponentFn) : undefined);
  if (!component) {
    const names = Object.keys(resolved);
    return {
      ok: false,
      error: {
        kind: 'no-component',
        message: names.length
          ? `Canvas exports no component (exports: ${names.join(', ')}). Export a default component.`
          : 'Canvas exports no component. Export a default component.',
      },
    };
  }
  return { ok: true, component, exports: resolved };
}
