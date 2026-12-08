// Pure helpers for the browser pane landing/recents/annotate fixtures.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANNOTATE_BLOCKS, DEVICE_DIMENSIONS, RECENTS, addAnnotation, filterRecents,
  isUrlLike, searchUrlFor, urlFromQuery,
} from './browserModel.ts';

describe('filterRecents', () => {
  it('keeps both fixture recents for an empty query', () => {
    assert.deepEqual(filterRecents('').map((r) => r.title), [
      'Redchats Changelog',
      'Redchats Docs',
    ]);
  });

  it('matches title and url case-insensitively', () => {
    assert.deepEqual(filterRecents('DOCS').map((r) => r.url), ['cursor.com/docs']);
    assert.deepEqual(filterRecents('changelog').map((r) => r.title), [
      'Redchats Changelog',
    ]);
    assert.deepEqual(filterRecents('nope'), []);
  });

  it('filters a caller-supplied list (cleared history stays empty)', () => {
    assert.deepEqual(filterRecents('', []), []);
    assert.equal(RECENTS.length, 2);
  });
});

describe('isUrlLike / searchUrlFor', () => {
  it('recognises bare hosts, https URLs, and localhost with ports', () => {
    assert.equal(isUrlLike('cursor.com/docs'), true);
    assert.equal(isUrlLike('https://cursor.com/changelog'), true);
    assert.equal(isUrlLike('localhost:5173/x'), true);
    assert.equal(isUrlLike('http://127.0.0.1:8901/'), true);
    assert.equal(isUrlLike('127.0.0.1:3000'), true);
    assert.equal(isUrlLike('http://[::1]:5173/x'), true);
  });

  it('rejects search phrases and empty input', () => {
    assert.equal(isUrlLike('good agent'), false);
    assert.equal(isUrlLike('good-agent'), false);
    assert.equal(isUrlLike('   '), false);
    assert.equal(isUrlLike(''), false);
  });

  it('passes URL-likes through and sends phrases to Google search', () => {
    assert.equal(searchUrlFor('cursor.com/docs'), 'cursor.com/docs');
    assert.equal(
      searchUrlFor('good agent'),
      'google.com/search?q=good%20agent',
    );
    assert.equal(searchUrlFor('  '), '');
  });
});

describe('urlFromQuery (screenshot target)', () => {
  it('prefers the submitted URL over the query text', () => {
    assert.equal(urlFromQuery('cursor.com/docs', 'https://example.com/a'), 'https://example.com/a');
    assert.equal(urlFromQuery('', 'cursor.com/docs'), 'https://cursor.com/docs');
  });

  it('falls back to a URL-like query and rejects plain searches', () => {
    assert.equal(urlFromQuery('https://cursor.com/changelog', null), 'https://cursor.com/changelog');
    assert.equal(urlFromQuery('localhost:5173/x', null), 'https://localhost:5173/x');
    assert.equal(urlFromQuery('good agent', null), null);
    assert.equal(urlFromQuery('   ', null), null);
    assert.equal(urlFromQuery('', '  '), null);
  });
});

describe('annotate fixtures', () => {
  it('carries the #rso results block and video-card blocks', () => {
    const labels = ANNOTATE_BLOCKS.map((b) => b.label);
    assert.ok(labels.includes('div'));
    assert.ok(labels.includes('div #rso'));
    assert.equal(labels.filter((l) => l === 'div .video-card').length, 2);
    assert.equal(new Set(ANNOTATE_BLOCKS.map((b) => b.id)).size, ANNOTATE_BLOCKS.length);
  });

  it('shows the 412 x 915 responsive device size', () => {
    assert.equal(DEVICE_DIMENSIONS, '412 × 915');
  });

  it('appends trimmed annotations and ignores blank notes', () => {
    const one = addAnnotation([], 'div #rso', '  make it airier  ');
    assert.deepEqual(one, [{ label: 'div #rso', text: 'make it airier' }]);
    assert.deepEqual(addAnnotation(one, 'div', '   '), one);
  });
});
