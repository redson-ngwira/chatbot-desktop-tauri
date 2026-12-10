import assert from 'node:assert/strict';
import { it } from 'node:test';
import { searchToolRows } from './searchMatches.ts';

it('keeps status lines and extracts search hit coordinates', () => {
  const rows = searchToolRows('search_files', '(partial search)\nsrc/main.rs:82:12: let key = "a:b";');
  assert.deepEqual(rows, [
    { text: '(partial search)' },
    { text: 'src/main.rs:82:12: let key = "a:b";', hit: {
      path: 'src/main.rs', line: 82, column: 12, excerpt: 'let key = "a:b";',
    } },
  ]);
  assert.equal(searchToolRows('shell', 'src/main.rs:82:12: unrelated'), null);
  assert.equal(searchToolRows('search_files', 'old.txt:7: old result'), null);
});
