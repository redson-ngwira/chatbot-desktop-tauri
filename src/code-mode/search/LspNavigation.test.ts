// SE-13 LSP client: closed ops, availability gating, named
// unavailable states — never an empty result masquerading as not found.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
import {
  LSP_OPS,
  LSP_UNAVAILABLE_REASON,
  lspAvailability,
  lspResultLine,
  requestLspNavigation,
  type LspRequestFn,
} from './LspNavigation.ts';

const okFn: LspRequestFn = async (req) => ({
  state: 'ok',
  op: req.op,
  locations: req.op === 'hover' ? [] : [{ path: 'src/a.ts', line: 3, column: 5 }],
  ...(req.op === 'hover' ? { text: 'fn main(): void' } : {}),
});

describe('lspAvailability', () => {
  it('requires both advertisement and injected seam', () => {
    assert.equal(lspAvailability({ lsp: true }, okFn), 'available');
    assert.equal(lspAvailability({ lsp: true }, undefined), 'unavailable-by-platform');
    assert.equal(lspAvailability(undefined, okFn), 'unavailable-by-platform');
    assert.equal(lspAvailability({ lsp: false }, okFn), 'unavailable-by-platform');
  });

  it('closed op set is exactly the SE-13 six', () => {
    assert.deepEqual([...LSP_OPS], [
      'definition', 'references', 'implementation', 'hover', 'workspaceSymbol', 'documentSymbol',
    ]);
  });
});

describe('requestLspNavigation', () => {
  it('without seam/advertisement: named unavailable, never empty-ok', async () => {
    const result = await requestLspNavigation(
      { op: 'definition', root: '/proj', path: 'src/a.ts', line: 1, column: 1 },
      {},
    );
    assert.equal(result.state, 'unavailable-by-platform');
    if (result.state === 'unavailable-by-platform') {
      assert.equal(result.reason, LSP_UNAVAILABLE_REASON);
      match(result.reason, /not .not found./);
    }
  });

  it('available seam resolves locations; zero-hover text passes through', async () => {
    const def = await requestLspNavigation(
      { op: 'definition', root: '/proj', path: 'src/a.ts', line: 1, column: 1 },
      { advertised: { lsp: true }, request: okFn },
    );
    assert.equal(def.state, 'ok');
    match(lspResultLine(def), /1 location/);
    const hover = await requestLspNavigation(
      { op: 'hover', root: '/proj', path: 'src/a.ts', line: 1, column: 1 },
      { advertised: { lsp: true }, request: okFn },
    );
    match(lspResultLine(hover), /fn main/);
  });

  it('seam failure is a named unavailable, not an empty result', async () => {
    const boom: LspRequestFn = async () => { throw new Error('server died'); };
    const result = await requestLspNavigation(
      { op: 'references', root: '/proj', path: 'src/a.ts', line: 1, column: 1 },
      { advertised: { lsp: true }, request: boom },
    );
    assert.equal(result.state, 'unavailable-by-platform');
    match(lspResultLine(result), /not empty/);
  });
});
