// Pure helpers for the browser pane landing/recents/annotate fixtures.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANNOTATE_BLOCKS, DEVICE_DIMENSIONS, RECENT_LIMIT, RECENTS, addAnnotation, annotationMessages,
  composeAnnotationMessage, filterRecents, isUrlLike, loadStoredRecents, pagePointForPercent,
  parseRecents, pickChipLabel, pickRectPercents, pointLabel,
  searchUrlFor, storeRecents, clearStoredRecents, urlFromQuery, withRecent,
} from './browserModel.ts';
import type { RecentsStorage } from './browserModel.ts';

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
    assert.equal(searchUrlFor('cursor.com/docs'), 'https://cursor.com/docs');
    assert.equal(searchUrlFor('https://cursor.com/changelog'), 'https://cursor.com/changelog');
    assert.equal(searchUrlFor('localhost:5173/x'), 'http://localhost:5173/x');
    assert.equal(searchUrlFor('127.0.0.1:3000'), 'http://127.0.0.1:3000');
    assert.equal(
      searchUrlFor('good agent'),
      'https://www.google.com/search?q=good%20agent',
    );
    assert.equal(searchUrlFor('hhhh'), 'https://www.google.com/search?q=hhhh');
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

describe('pointLabel (screenshot annotate)', () => {
  it('formats rounded, clamped percents', () => {
    assert.equal(pointLabel(42.4, 17.6), 'point 42%/18%');
    assert.equal(pointLabel(-3, 140), 'point 0%/100%');
    assert.equal(pointLabel(0, 100), 'point 0%/100%');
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

function fakeStorage(initial: Record<string, string> = {}): RecentsStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('real recents persistence', () => {
  it('prepends newest-first, dedupes by url, and leaves blank urls unchanged', () => {
    const one = withRecent([], { title: 'Docs', url: 'example.com/docs' });
    const two = withRecent(one, { title: 'Home', url: 'example.com' });
    assert.deepEqual(two.map((r) => r.title), ['Home', 'Docs']);
    const bumped = withRecent(two, { title: 'Docs v2', url: 'example.com/docs' });
    assert.deepEqual(bumped.map((r) => r.url), ['example.com/docs', 'example.com']);
    assert.equal(bumped[0]?.title, 'Docs v2');
    assert.deepEqual(withRecent(two, { title: 'x', url: '  ' }), two);
  });

  it('caps history at the limit, newest first', () => {
    let recents: { title: string; url: string }[] = [];
    for (let i = 0; i < RECENT_LIMIT + 5; i += 1) {
      recents = withRecent(recents, { title: `p${i}`, url: `example.com/${i}` });
    }
    assert.equal(recents.length, RECENT_LIMIT);
    assert.equal(recents[0]?.url, `example.com/${RECENT_LIMIT + 4}`);
  });

  it('parses stored JSON defensively (junk reads empty, bad rows skipped)', () => {
    assert.deepEqual(parseRecents(null), []);
    assert.deepEqual(parseRecents('not json'), []);
    assert.deepEqual(parseRecents('{"url":"x"}'), []);
    assert.deepEqual(parseRecents('[{"url":"a.com"},{"title":1,"url":"b.com"},{"url":""}]'), [
      { title: 'a.com', url: 'a.com' },
      { title: 'b.com', url: 'b.com' },
    ]);
  });

  it('round-trips through storage, and clear removes it', () => {
    const storage = fakeStorage();
    const recents = withRecent([], { title: 'Changelog', url: 'example.com/changelog' });
    storeRecents(recents, storage);
    assert.deepEqual(loadStoredRecents(storage), recents);
    clearStoredRecents(storage);
    assert.deepEqual(loadStoredRecents(storage), []);
  });

  it('tolerates throwing storage (locked webview)', () => {
    const storage: RecentsStorage = {
      getItem: () => { throw new Error('locked'); },
      setItem: () => { throw new Error('locked'); },
      removeItem: () => { throw new Error('locked'); },
    };
    assert.deepEqual(loadStoredRecents(storage), []);
    storeRecents([{ title: 't', url: 'u' }], storage); // must not throw
    clearStoredRecents(storage); // must not throw
  });
});

describe('composeAnnotationMessage', () => {
  it('composes one numbered line per note with the submitted url as context', () => {
    const text = composeAnnotationMessage(
      [
        { label: 'div #rso', text: 'make results airier' },
        { label: 'div', text: 'search box too wide' },
      ],
      { url: 'google.com/search?q=agents' },
    );
    assert.ok(text.startsWith('Browser annotations for google.com/search?q=agents:'));
    assert.ok(/^1\. div #rso: make results airier$/m.test(text));
    assert.ok(/^2\. div: search box too wide$/m.test(text));
  });

  it('falls back to the query, then a bare header; empty notes compose empty', () => {
    assert.ok(composeAnnotationMessage([{ label: 'div', text: 'x' }], { query: 'good agent' })
      .startsWith('Browser annotations for good agent:'));
    assert.equal(composeAnnotationMessage([{ label: 'div', text: 'x' }]), 'Browser annotations:\n1. div: x');
    assert.equal(composeAnnotationMessage([]), '');
  });

  it('keeps selector, tag, and element text per picked note', () => {
    const text = composeAnnotationMessage(
      [{
        label: 'div#rso', text: 'make it airier', selector: '#rso', tag: 'div',
        elementText: 'Results', xPct: 42, yPct: 17,
      }],
      { url: 'https://example.com/search' },
    );
    assert.equal(
      text,
      'Browser annotations for https://example.com/search:\n1. div#rso (selector #rso · tag div · "Results"): make it airier',
    );
  });
});

describe('annotationMessages (batch edits)', () => {
  const notes = [
    { label: 'div#rso', text: 'airier', selector: '#rso', tag: 'div', elementText: 'Results' },
    { label: 'point 10%/20%', text: 'too wide' },
  ];
  it('batch ON sends one message with the full numbered list', () => {
    const messages = annotationMessages(notes, { url: 'example.com' }, true);
    assert.equal(messages.length, 1);
    assert.ok(/^1\. div#rso/m.test(messages[0] ?? ''));
    assert.ok(/^2\. point 10%\/20%: too wide$/m.test(messages[0] ?? ''));
  });

  it('batch OFF sends one message per note, keeping global numbers', () => {
    const messages = annotationMessages(notes, { url: 'example.com' }, false);
    assert.equal(messages.length, 2);
    assert.ok((messages[0] ?? '').startsWith('Browser annotations for example.com:'));
    assert.ok(/^1\. div#rso \(selector/m.test(messages[0] ?? ''));
    assert.equal(messages[1], 'Browser annotations for example.com:\n2. point 10%/20%: too wide');
    assert.deepEqual(annotationMessages([], { url: 'example.com' }, true), []);
    assert.deepEqual(annotationMessages([], { url: 'example.com' }, false), []);
  });
});

describe('pagePointForPercent (screenshot % -> CSS page px)', () => {
  const desktop = { width: 1440, height: 900 };
  it('maps percents onto the CSS viewport (Desktop preset, dpr 1)', () => {
    assert.deepEqual(pagePointForPercent(50, 50, desktop), { x: 720, y: 450 });
    assert.deepEqual(pagePointForPercent(0, 100, desktop), { x: 0, y: 900 });
    assert.deepEqual(pagePointForPercent(25, 10, { width: 412, height: 915 }), { x: 103, y: 92 });
  });

  it('clamps out-of-range percents and rejects degenerate viewports', () => {
    assert.deepEqual(pagePointForPercent(-5, 140, desktop), { x: 0, y: 900 });
    assert.equal(pagePointForPercent(50, 50, null), null);
    assert.equal(pagePointForPercent(50, 50, undefined), null);
    assert.equal(pagePointForPercent(50, 50, { width: 0, height: 900 }), null);
    assert.equal(pagePointForPercent(50, 50, { width: NaN, height: 900 }), null);
  });
});

describe('pickChipLabel / pickRectPercents', () => {
  it('joins tag + id selector like Cursor chips (div#rso)', () => {
    assert.equal(pickChipLabel({ selector: '#rso', tag: 'div' }), 'div#rso');
    assert.equal(pickChipLabel({ selector: '#target', tag: 'DIV' }), 'div#target');
    assert.equal(pickChipLabel({ selector: '#solo' }), '#solo');
  });

  it('passes selector paths through and falls back to tag, then element', () => {
    assert.equal(
      pickChipLabel({ selector: 'body > div:nth-of-type(1)', tag: 'div' }),
      'body > div:nth-of-type(1)',
    );
    assert.equal(pickChipLabel({ selector: '', tag: 'select' }), 'select');
    assert.equal(pickChipLabel({}), 'element');
  });

  it('converts a CSS rect to percents, clamped inside the viewport', () => {
    assert.deepEqual(
      pickRectPercents({ x: 144, y: 90, width: 288, height: 180 }, { width: 1440, height: 900 }),
      { xPct: 10, yPct: 10, widthPct: 20, heightPct: 20 },
    );
    assert.deepEqual(
      pickRectPercents({ x: 1300, y: 800, width: 500, height: 500 }, { width: 1440, height: 900 }),
      { xPct: 90.28, yPct: 88.89, widthPct: 9.72, heightPct: 11.11 },
    );
    assert.equal(pickRectPercents({ x: 0, y: 0, width: 10, height: 10 }, null), null);
  });
});

describe('addAnnotation with pick identity', () => {
  it('stores selector/tag/element text and the point anchor', () => {
    const notes = addAnnotation([], 'div#rso', 'airier', {
      selector: '#rso', tag: 'div', elementText: 'Results', xPct: 42.5, yPct: 17,
    });
    assert.deepEqual(notes, [{
      label: 'div#rso', text: 'airier', selector: '#rso', tag: 'div',
      elementText: 'Results', xPct: 42.5, yPct: 17,
    }]);
  });

  it('point-fallback notes keep only the anchor (no identity keys)', () => {
    const notes = addAnnotation([], 'point 42%/17%', 'airier', { xPct: 42, yPct: 17 });
    assert.deepEqual(notes, [{ label: 'point 42%/17%', text: 'airier', xPct: 42, yPct: 17 }]);
  });
});
