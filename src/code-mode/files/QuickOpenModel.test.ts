// Quick-open ranking + provider (F-02/F-11): pinned tiers
// exact > prefix > name-contains > path-contains, fuzzy last,
// bridge order preserved for an empty query.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createPathSearchProvider, parseQuickOpenQuery, pathTier, rankPaths,
} from './QuickOpenModel.ts';

describe('quick-open ranking (F-02)', () => {
  it('pins exact > prefix > name > path', () => {
    const ranked = rankPaths([
      'src/deep/readme.md',
      'reader/guide.md',
      'src/read.ts',
      'src/readme-helper.ts',
      'read.ts',
    ], 'read');
    assert.deepEqual(ranked.map((r) => r.path), [
      'read.ts', // basename prefix, shorter first
      'src/read.ts', // basename prefix
      'src/deep/readme.md', // basename prefix
      'src/readme-helper.ts', // basename prefix
      'reader/guide.md', // path-contains only
    ]);
    const tiers = Object.fromEntries(ranked.map((r) => [r.path, r.tier]));
    assert.equal(tiers['read.ts'], 1); // 'read.ts' starts with 'read'
    assert.equal(tiers['src/read.ts'], 1);
    assert.equal(pathTier('read.ts', 'read.ts'), 0); // exact basename equality
    assert.equal(tiers['src/readme-helper.ts'], 1);
    assert.equal(tiers['src/deep/readme.md'], 1);
    assert.equal(tiers['reader/guide.md'], 3);
  });

  it('routes name-contains above path-contains', () => {
    assert.equal(pathTier('a/breader.ts', 'read'), 2);
    assert.equal(pathTier('reader/x.ts', 'read'), 3);
    const ranked = rankPaths(['reader/x.ts', 'a/breader.ts'], 'read');
    assert.equal(ranked[0]?.path, 'a/breader.ts');
  });

  it('is case-insensitive and excludes non-matches', () => {
    assert.equal(pathTier('Src/Read.TS', 'read.ts'), 0);
    assert.equal(pathTier('Src/Read.TS', 'read'), 1);
    assert.deepEqual(rankPaths(['a.ts', 'b.ts'], 'zzz'), []);
  });

  it('puts fuzzy subsequence below every pinned tier', () => {
    const ranked = rankPaths(['r-d.ts', 'rd.ts'], 'rd');
    assert.equal(ranked[0]?.path, 'rd.ts'); // exact tier 0
    assert.equal(ranked[1]?.path, 'r-d.ts'); // subsequence tier 4
    assert.equal(pathTier('r-d.ts', 'rd'), 4);
    assert.equal(pathTier('x/readme.ts', 'rd'), 4); // r…d subsequence, no pinned tier
  });

  it('preserves bridge order for an empty query and honors cap', () => {
    const paths = ['z.ts', 'a/b.ts', 'm.ts'];
    assert.deepEqual(rankPaths(paths, '').map((r) => r.path), paths);
    assert.deepEqual(rankPaths(paths, '', 2).map((r) => r.path), ['z.ts', 'a/b.ts']);
    assert.equal(rankPaths(['read.ts', 'readme.ts', 'x/read.ts'], 'read', 1)[0]?.path, 'read.ts');
  });
});

describe('path-search provider (F-11)', () => {
  it('parses folder drills', () => {
    assert.deepEqual(parseQuickOpenQuery('src/'), { text: 'src', folderDrill: true, dirPrefix: '' });
    assert.deepEqual(parseQuickOpenQuery('src/deep/'), { text: 'deep', folderDrill: true, dirPrefix: 'src/' });
    assert.deepEqual(parseQuickOpenQuery('read'), { text: 'read', folderDrill: false, dirPrefix: '' });
  });

  it('forwards to the bridge and states the exclusion policy', async () => {
    const seen: string[] = [];
    const provider = createPathSearchProvider({
      root: '/p',
      findPaths: async (args) => {
        seen.push(args.query);
        return { generation: 1, paths: ['src/read.ts', 'other/read.ts'], omittedCount: 2, limited: true, limitReasons: ['entry-cap'] };
      },
    });
    const result = await provider('read');
    assert.deepEqual(seen, ['read']);
    assert.equal(result.items.length, 2);
    assert.equal(result.limited, true);
    assert.equal(result.omittedCount, 2);
    assert.ok(result.exclusionNote.includes('not listed'));
  });

  it('keeps a folder drill under its prefix', async () => {
    const provider = createPathSearchProvider({
      root: '/p',
      findPaths: async () => ({
        generation: 1, paths: ['src/deep-a.ts', 'else/deep-b.ts'], omittedCount: 0, limited: false, limitReasons: [],
      }),
    });
    const result = await provider('src/deep');
    // 'src/deep' has no trailing slash: no drill filter; the full
    // text ranks as a path query, so only the src/ path matches.
    assert.deepEqual(result.items.map((i) => i.path), ['src/deep-a.ts']);
    const drilled = await provider('src/');
    assert.deepEqual(drilled.items.map((i) => i.path), ['src/deep-a.ts']);
  });
});
