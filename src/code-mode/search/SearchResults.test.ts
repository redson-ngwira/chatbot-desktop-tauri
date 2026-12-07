// Search result model (SE-02/03/04/06/16): grouping, retained-page
// paging, distinct footers, include parsing, mode capabilities.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SearchMatch, SearchPayload } from '../bridge/shapes/project.ts';
import {
  EXCLUSION_POLICY_LINE, LITERAL_SEMANTICS_LINE, SEARCH_MODE_CAPABILITIES,
  deriveFooters, groupMatchesByFile, limitGroupedHits, modeCapability,
  parseIncludeInput, scopeLabel, validateLiteralQuery, visibleModes,
} from './SearchResults.ts';

const hit = (path: string, line: number, column = 1, proposed = false): SearchMatch =>
  ({ path, line, column, excerpt: `${path} hit`, proposed });

type TestPayload = SearchPayload & { spillPath?: string | null };
const payload = (patch: Partial<TestPayload>): TestPayload => ({
  generation: 1, matches: [], omittedCount: 0, totalMatches: 0,
  limited: false, limitReasons: [], partialFiles: [], ...patch,
});

/** This repo's assert typings lack match/doesNotMatch; test() is the house style. */
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);
const noMatch = (value: string, re: RegExp, msg?: string): void =>
  assert.equal(re.test(value), false, msg);

describe('grouping (SE-02 display)', () => {
  it('groups by file in first-seen order, hits by line/col', () => {
    const groups = groupMatchesByFile([
      hit('b.ts', 9), hit('a.ts', 3, 5), hit('b.ts', 2, 1), hit('a.ts', 3, 1),
    ]);
    assert.deepEqual(groups.map((g) => g.path), ['b.ts', 'a.ts']);
    assert.deepEqual(groups[0]?.matches.map((m) => m.line), [2, 9]);
    assert.deepEqual(groups[1]?.matches.map((m) => m.column), [1, 5]);
  });

  it('preserves per-hit proposed; group flag is any', () => {
    const groups = groupMatchesByFile([hit('x.ts', 1, 1, false), hit('x.ts', 2, 1, true)]);
    assert.equal(groups[0]?.proposed, true);
    assert.deepEqual(groups[0]?.matches.map((m) => m.proposed), [false, true]);
  });

  it('pages locally inside the retained set without inventing rows', () => {
    const groups = groupMatchesByFile([
      hit('a.ts', 1), hit('a.ts', 2), hit('b.ts', 1), hit('b.ts', 2), hit('b.ts', 3),
    ]);
    const page = limitGroupedHits(groups, 3);
    assert.equal(page.shown, 3);
    assert.equal(page.retained, 5);
    assert.equal(page.hasMore, true);
    assert.deepEqual(page.groups.map((g) => g.matches.length), [2, 1]);
    assert.equal(limitGroupedHits(groups, 99).hasMore, false);
    assert.equal(limitGroupedHits(groups, 0).shown, 0);
  });
});

describe('footers stay distinct (SE-02/SE-07/SE-16)', () => {
  it('omitted, limited-cause, and partial lines never fold together', () => {
    const f = deriveFooters(payload({
      matches: [hit('a.ts', 1), hit('big.ts', 2)],
      totalMatches: 300, omittedCount: 298,
      limited: true, limitReasons: ['retained-page', 'partial-files', 'timeout'],
      partialFiles: ['big.ts', 'huge.ts'],
    }));
    assert.equal(f.summaryLine, '2 shown · 300 total matches');
    match(f.omittedLine ?? '', /298 more matches beyond the retained page/);
    match(f.limitedLine ?? '', /retained page full \(250 matches\)/);
    match(f.limitedLine ?? '', /timed out \(10 s\)/);
    noMatch(f.limitedLine ?? '', /Partial files/, 'partial cause is its own line');
    match(f.partialLine ?? '', /Partial files.*big\.ts, huge\.ts/);
    noMatch(f.partialLine ?? '', /298/);
    noMatch(f.omittedLine ?? '', /partial/i);
    assert.deepEqual(f.partialFiles, ['big.ts', 'huge.ts']);
  });

  it('partial-only limitation still gets its own line and no limited line', () => {
    const f = deriveFooters(payload({
      matches: [hit('a.ts', 1)], totalMatches: 1,
      limited: true, limitReasons: ['partial-files'], partialFiles: ['a.ts'],
    }));
    assert.equal(f.omittedLine, null);
    assert.equal(f.limitedLine, null);
    match(f.partialLine ?? '', /Partial files.*a\.ts/);
  });

  it('names each collection cause distinctly', () => {
    const f = deriveFooters(payload({
      matches: [hit('a.ts', 1)], totalMatches: 30, omittedCount: 29,
      limited: true,
      limitReasons: ['entry-cap', 'total-bytes-cap', 'file-bytes-cap', 'per-file-cap'],
      partialFiles: [],
    }));
    for (const text of ['entry cap', 'total-bytes cap', 'file-bytes cap', 'per-file cap']) {
      match(f.limitedLine ?? '', new RegExp(text));
    }
  });

  it('spill line appears only with a backend-supplied path (SE-07)', () => {
    const none = deriveFooters(payload({ totalMatches: 9, omittedCount: 9 }));
    assert.equal(none.spillLine, null);
    const some = deriveFooters(payload({
      totalMatches: 9, omittedCount: 8, spillPath: '/tmp/spill.txt',
    }));
    match(some.spillLine ?? '', /Full result stored at \/tmp\/spill\.txt — 8 more matches\./);
  });

  it('no proposed flag is invented when the host sends none (SE-01)', () => {
    const f = deriveFooters(payload({ matches: [hit('a.ts', 1)], totalMatches: 1 }));
    assert.equal(f.anyProposed, false);
  });
});

describe('semantics + scope + exclusion copy (SE-01/04/08)', () => {
  it('prints literal, case-sensitive, metachar-literal, excerpt bound', () => {
    match(LITERAL_SEMANTICS_LINE, /Case-sensitive literal substring/);
    match(LITERAL_SEMANTICS_LINE, /metacharacters are literal, not regex/);
    match(LITERAL_SEMANTICS_LINE, /280 chars/);
    match(LITERAL_SEMANTICS_LINE, /not fuzzy, not a path search/);
  });

  it('labels disk-only vs disk + task proposals', () => {
    assert.equal(scopeLabel(true), 'disk + task proposals');
    assert.equal(scopeLabel(false), 'disk only');
  });

  it('states the exclusion policy so zero ≠ absent', () => {
    match(EXCLUSION_POLICY_LINE, /hidden, credential, generated/);
    match(EXCLUSION_POLICY_LINE, /Zero hits can mean filtered, not absent/);
  });
});

describe('query + include validation (SE-04/SE-06)', () => {
  it('mirrors the crate literal bounds', () => {
    assert.equal(validateLiteralQuery(''), 'Query is empty.');
    match(validateLiteralQuery('x'.repeat(513)) ?? '', /513 > 512/);
    match(validateLiteralQuery('a\nb') ?? '', /Line breaks/);
    assert.equal(validateLiteralQuery('.*['), null, 'metachars are valid literal text');
  });

  it('parses comma-separated include patterns', () => {
    assert.deepEqual(parseIncludeInput('*.rs, src/** ,'), {
      patterns: ['*.rs', 'src/**'], error: null,
    });
    assert.deepEqual(parseIncludeInput(''), { patterns: [], error: null });
  });

  it('names invalid include patterns instead of searching wide', () => {
    match(parseIncludeInput('a\\b').error ?? '', /not a separator/);
    match(parseIncludeInput('/abs/**').error ?? '', /project-relative/);
    match(parseIncludeInput('../x').error ?? '', /"\.\." segments/);
    match(parseIncludeInput(Array(33).fill('*.rs').join(',')).error ?? '', /Too many/);
    match(parseIncludeInput('x'.repeat(257)).error ?? '', /pattern too long|too long/i);
  });
});

describe('mode capabilities (SE-10/11/17 sequencing)', () => {
  it('literal available; regex unavailable-with-reason; structural/ranked absent', () => {
    assert.deepEqual(
      SEARCH_MODE_CAPABILITIES.map((c) => [c.id, c.state]),
      [
        ['literal', 'available'],
        ['regex', 'unavailable'],
        ['structural', 'absent'],
        ['bm25', 'absent'],
      ],
    );
    match(modeCapability('regex').reason ?? '', /RP-U20/);
    match(modeCapability('regex').reason ?? '', /no silent fallback/);
  });

  it('the switch renders available + labelled-unavailable, never absent modes', () => {
    assert.deepEqual(visibleModes().map((c) => c.id), ['literal', 'regex']);
  });
});
