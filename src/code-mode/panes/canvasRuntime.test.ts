// Live TSX canvas compilation: allowlisted imports execute,
// everything else is a human error (never a source dump).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import * as JsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';
import { compileCanvasSource, friendlyCanvasError } from './canvasRuntime.ts';

const sdk = {
  Stat: ({ label, value }: { label: string; value: unknown }) => `${label}=${String(value)}`,
};
const requireMap = {
  react: React,
  'react/jsx-runtime': JsxRuntime,
  'cursor/canvas': sdk,
  'redchats/canvas': sdk,
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tsLib = ts as any;

describe('canvasRuntime compile', () => {
  it('compiles default-export TSX against cursor/canvas', () => {
    const source = `
      import { Stat } from 'cursor/canvas';
      export default function Board() { return Stat({ label: 'Revenue', value: '$48.2k' }); }
    `;
    const Board = compileCanvasSource(source, requireMap, tsLib);
    assert.equal(Board({} as never), 'Revenue=$48.2k');
  });

  it('resolves a named component export when asked', () => {
    const source = `export function Panel() { return 'panel'; }`;
    const Panel = compileCanvasSource(source, requireMap, tsLib, 'Panel');
    assert.equal(Panel({} as never), 'panel');
  });

  it('rejects imports outside the allowlist with the rule named', () => {
    assert.throws(
      () => compileCanvasSource(`import { readFileSync } from 'node:fs'; export default () => readFileSync;`, requireMap, tsLib),
      /not available.*cursor\/canvas/s,
    );
    assert.throws(
      () => compileCanvasSource(`import { map } from 'lodash'; export default () => map;`, requireMap, tsLib),
      /not available/,
    );
  });

  it('reports syntax errors as compile errors, not source dumps', () => {
    assert.throws(
      () => compileCanvasSource('export default function {', requireMap, tsLib),
      /Canvas compile error at line 1, column \d+:/,
    );
  });

  it('locates JSX syntax errors by line and column (HTML comments)', () => {
    const source = [
      'export default function Board() {',
      '  return (<!-- not a JSX comment --><div />);',
      '}',
    ].join('\n');
    assert.throws(
      () => compileCanvasSource(source, requireMap, tsLib),
      /Canvas compile error at line 2, column \d+: .*expected/,
    );
  });

  it('names the hooks fix for top-level hook calls', () => {
    assert.match(
      friendlyCanvasError('Invalid hook call. Hooks can only be called inside a component.'),
      /must be called inside the exported component/,
    );
  });

  it('requires a component export', () => {
    assert.throws(
      () => compileCanvasSource('export const title = "Nope";', requireMap, tsLib),
      /no component to render/i,
    );
  });
});
