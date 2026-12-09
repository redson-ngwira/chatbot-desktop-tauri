// Canvas runtime: esbuild/TypeScript transform -> shimmed CJS execute,
// hash cache, typed failures, and the pure kit helpers in canvasData.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { transformSync } from 'esbuild';
import { jsx } from 'react/jsx-runtime';
import {
  CANVAS_KIT_SPECIFIERS, createCanvasRequire, executeCanvasCode, loadTypeScriptTranspiler,
  resetCanvasRuntimeForTest, transformCanvasSource, canvasSourceHash,
  type CanvasTranspiler,
} from './canvasRuntime.ts';
import { chartTicks, filterRows, sortRows } from './canvasData.ts';

/** Node-only transpiler proof: esbuild transformSync -> CommonJS. */
const esbuildTranspile: CanvasTranspiler = (source) =>
  transformSync(source, { loader: 'tsx', format: 'cjs', jsx: 'automatic', target: 'es2022' }).code;

const fakeCard = (props: Record<string, unknown>) => ({ marker: 'Card', props });
const fakeStat = (props: Record<string, unknown>) => ({ marker: 'Stat', props });
const deps = (over: Partial<Parameters<typeof executeCanvasCode>[1]> = {}) => ({
  kit: { Card: fakeCard, Stat: fakeStat },
  react: {},
  jsxRuntime: { jsx, jsxs: jsx, Fragment: 'Fragment' },
  ...over,
});

const BOARD = [
  "import { Card, Stat } from 'cursor/canvas';",
  'export default function Board() {',
  '  return <Card title="T"><Stat label="Revenue" value="$48.2k" tone="green" /></Card>;',
  '}',
].join('\n');

describe('canvasRuntime transform (esbuild)', () => {
  it('hash is stable and content-sensitive', () => {
    assert.equal(canvasSourceHash(BOARD), canvasSourceHash(BOARD));
    assert.notEqual(canvasSourceHash(BOARD), canvasSourceHash(`${BOARD}\n`));
  });

  it('fixture-like source with kit import -> CJS with no ESM statements', () => {
    resetCanvasRuntimeForTest();
    const out = transformCanvasSource(BOARD, esbuildTranspile, { transpilerId: 'esbuild' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    assert.equal(out.fromCache, false);
    assert.equal(/^\s*import\s/m.test(out.code), false);
    assert.match(out.code, /require\(|cursor\/canvas/);
  });

  it('executes through the kit shim and picks the default component', () => {
    const out = transformCanvasSource(BOARD, esbuildTranspile, { transpilerId: 'esbuild' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    const run = executeCanvasCode(out.code, deps());
    assert.equal(run.ok, true);
    if (!run.ok) return;
    const tree = run.component({}) as { type: unknown; props: { title: string; children: { type: unknown } } };
    assert.equal(tree.type, fakeCard);
    assert.equal(tree.props.title, 'T');
    assert.equal(tree.props.children.type, fakeStat);
  });

  it('shims @cursor/canvas too', () => {
    assert.ok(CANVAS_KIT_SPECIFIERS.includes('@cursor/canvas'));
    const src = BOARD.replace('cursor/canvas', '@cursor/canvas');
    const out = transformCanvasSource(src, esbuildTranspile, { transpilerId: 'esbuild' });
    assert.equal(out.ok, true);
    if (out.ok) assert.equal(executeCanvasCode(out.code, deps()).ok, true);
  });

  it('unsupported import -> typed unsupported-import error', () => {
    const src = "import { identity } from 'lodash';\nexport default function X() { return identity(1); }";
    const out = transformCanvasSource(src, esbuildTranspile, { transpilerId: 'esbuild' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    const run = executeCanvasCode(out.code, deps());
    assert.equal(run.ok, false);
    if (!run.ok) {
      assert.equal(run.error.kind, 'unsupported-import');
      assert.match(run.error.message, /lodash/);
    }
  });

  it('esbuild syntax error -> typed transform-failed error', () => {
    const out = transformCanvasSource('export default function X() { return <Card>; }', esbuildTranspile, {
      transpilerId: 'esbuild',
    });
    assert.equal(out.ok, false);
    if (!out.ok) assert.equal(out.error.kind, 'transform-failed');
  });

  it('module with no component -> typed no-component error', () => {
    const out = transformCanvasSource('export const answer = 42;', esbuildTranspile, {
      transpilerId: 'esbuild',
    });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    const run = executeCanvasCode(out.code, deps());
    assert.equal(run.ok, false);
    if (!run.ok) assert.equal(run.error.kind, 'no-component');
  });

  it('picks the named component export when there is no default', () => {
    const src = 'export function Panel() { return null; }\nexport const other = 1;';
    const out = transformCanvasSource(src, esbuildTranspile, { transpilerId: 'esbuild' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    const run = executeCanvasCode(out.code, deps({ componentName: 'Panel' }));
    assert.equal(run.ok, true);
  });

  it('network API in source -> unsupported-api, transpiler never runs', () => {
    let calls = 0;
    const counting: CanvasTranspiler = (s) => { calls += 1; return esbuildTranspile(s); };
    const out = transformCanvasSource("export default function X() { fetch('/x'); return null; }", counting);
    assert.equal(out.ok, false);
    if (!out.ok) {
      assert.equal(out.error.kind, 'unsupported-api');
      assert.match(out.error.message, /fetch/);
    }
    assert.equal(calls, 0);
  });

  it('cache: second transform of same source hits cache by hash', () => {
    let calls = 0;
    const counting: CanvasTranspiler = (s) => { calls += 1; return esbuildTranspile(s); };
    const first = transformCanvasSource(BOARD, counting, { transpilerId: 'counting' });
    const second = transformCanvasSource(BOARD, counting, { transpilerId: 'counting' });
    assert.equal(calls, 1);
    assert.equal(first.ok && !first.fromCache, true);
    assert.equal(second.ok && second.fromCache, true);
    if (first.ok && second.ok) assert.equal(second.hash, first.hash);
    resetCanvasRuntimeForTest();
    transformCanvasSource(BOARD, counting, { transpilerId: 'counting' });
    assert.equal(calls, 2);
  });
});

describe('canvasRuntime transform (TypeScript, browser path)', () => {
  it('syntax error -> typed syntax error with diagnostics', async () => {
    const transpile = await loadTypeScriptTranspiler();
    const out = transformCanvasSource('export default function X() { return <Card>; }', transpile, {
      transpilerId: 'typescript',
    });
    assert.equal(out.ok, false);
    if (!out.ok) {
      assert.equal(out.error.kind, 'syntax');
      assert.match(out.error.message, /TS\d+/);
    }
  });

  it('executes hooks via shimmed react (fake useState)', async () => {
    const transpile = await loadTypeScriptTranspiler();
    const src = [
      "import { Card } from 'cursor/canvas';",
      "import { useState } from 'react';",
      'export default function X() { const [n] = useState(42); return <Card title={String(n)} />; }',
    ].join('\n');
    const out = transformCanvasSource(src, transpile, { transpilerId: 'typescript' });
    assert.equal(out.ok, true);
    if (!out.ok) return;
    const run = executeCanvasCode(out.code, deps({ react: { useState: (v: unknown) => [v, () => undefined] } }));
    assert.equal(run.ok, true);
    if (!run.ok) return;
    const tree = run.component({}) as { type: unknown; props: { title: string } };
    assert.equal(tree.type, fakeCard);
    assert.equal(tree.props.title, '42');
  });
});

describe('createCanvasRequire', () => {
  it('maps kit/react/jsx specifiers and refuses the rest', () => {
    const d = deps();
    const requireFn = createCanvasRequire(d);
    assert.equal(requireFn('cursor/canvas'), d.kit);
    assert.equal(requireFn('@cursor/canvas'), d.kit);
    assert.equal(requireFn('react'), d.react);
    assert.equal(requireFn('react/jsx-runtime'), d.jsxRuntime);
    let threw = '';
    try { requireFn('fs'); } catch (e) { threw = e instanceof Error ? e.message : String(e); }
    assert.match(threw, /not supported/);
  });
});

describe('canvasData kit helpers', () => {
  it('filterRows matches any cell case-insensitively; blank keeps all', () => {
    const rows = [{ name: 'Alpha', n: 2 }, { name: 'beta', n: 10 }];
    assert.deepEqual(filterRows(rows, 'ALP'), [rows[0]]);
    assert.deepEqual(filterRows(rows, '10'), [rows[1]]);
    assert.deepEqual(filterRows(rows, '  '), rows);
  });

  it('sortRows sorts numbers numerically, strings lexically, desc reverses', () => {
    const rows = [{ name: 'c', n: 10 }, { name: 'a', n: 2 }, { name: 'b', n: 1 }];
    assert.deepEqual(sortRows(rows, 'n').map((r) => r.n), [1, 2, 10]);
    assert.deepEqual(sortRows(rows, 'name', 'desc').map((r) => r.name), ['c', 'b', 'a']);
    assert.deepEqual(rows.map((r) => r.name), ['c', 'a', 'b']); // input untouched
  });

  it('chartTicks descends to zero and degenerates safely', () => {
    assert.deepEqual(chartTicks(6000), [6000, 4500, 3000, 1500, 0]);
    assert.deepEqual(chartTicks(0), [0]);
    assert.deepEqual(chartTicks(100, 2), [100, 50, 0]);
  });
});
