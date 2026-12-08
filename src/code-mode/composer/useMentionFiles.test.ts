import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { flattenMentionFiles } from './useMentionFiles.ts';

describe('flattenMentionFiles', () => {
  it('keeps files only, derives basenames, and caps the list', () => {
    const files = flattenMentionFiles([
      { path: 'src', kind: 'directory' },
      { path: 'src/app/data.ts', kind: 'file' },
      { path: 'README.md', kind: 'file' },
    ]);
    assert.deepEqual(files, [
      { id: 'src/app/data.ts', name: 'data.ts', path: 'src/app/data.ts' },
      { id: 'README.md', name: 'README.md', path: 'README.md' },
    ]);
    const many = flattenMentionFiles(
      Array.from({ length: 5 }, (_, i) => ({ path: `f${i}.txt`, kind: 'file' as const })),
      2,
    );
    assert.equal(many.length, 2);
  });
});
