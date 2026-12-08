import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseInline, parseMarkdown, safeImageSrc, safeLinkHref } from './markdown.ts';

describe('parseMarkdown', () => {
  it('splits paragraphs, bold headings, and bullet lists (00_44_52 shape)', () => {
    const blocks = parseMarkdown(
      '**Recommendation: Python + MetaTrader 5**, not Go.\n\n**What we\'ll build**\n\n- Pluggable strategies\n- Shared risk manager\n\nApprove the plan.',
    );
    assert.deepEqual(blocks.map((b) => b.type), ['p', 'p', 'ul', 'p']);
    const list = blocks[2];
    assert.equal(list.type === 'ul' ? list.items.length : 0, 2);
  });

  it('parses headings, numbered lists, and fences', () => {
    const blocks = parseMarkdown('# Title\n\n1. first\n2. second\n\n```\ncode line\n```');
    assert.deepEqual(blocks.map((b) => b.type), ['h', 'ol', 'code']);
    assert.equal(blocks[2].type === 'code' ? blocks[2].text : '', 'code line');
  });

  it('joins soft-wrapped paragraph lines', () => {
    assert.deepEqual(parseMarkdown('line one\nline two'), [
      { type: 'p', text: 'line one line two' },
    ]);
  });
});

describe('parseInline', () => {
  it('marks bold and code spans', () => {
    assert.deepEqual(parseInline('the **bold** and `MetaTrader5` package'), [
      { text: 'the ' },
      { text: 'bold', bold: true },
      { text: ' and ' },
      { text: 'MetaTrader5', code: true },
      { text: ' package' },
    ]);
  });

  it('marks canvas: and http inline links with their URLs', () => {
    assert.deepEqual(parseInline('Created [Storefront overview](canvas://storefront) — see [docs](https://example.com/a)'), [
      { text: 'Created ' },
      { text: 'Storefront overview', link: 'canvas://storefront' },
      { text: ' — see ' },
      { text: 'docs', link: 'https://example.com/a' },
    ]);
  });

  it('keeps an unmatched [ literal (no link applied)', () => {
    const parts = parseInline('a [bracket with no close');
    assert.equal(parts.map((p) => p.text).join(''), 'a [bracket with no close');
    assert.ok(parts.every((p) => !p.link));
  });

  it('keeps unmatched markers literal (no marks applied)', () => {
    const parts = parseInline('a ** b ` c');
    assert.equal(parts.map((p) => p.text).join(''), 'a ** b ` c');
    assert.ok(parts.every((p) => !p.bold && !p.code));
  });
});

describe('markdown subset: rich sample', () => {
  const RICH = [
    '# Title one', '', '## Title two', '', 'Para with *italic*, _also italic_',
    'and ~~gone~~ plus `code`.', '', '> quoted **bold** line', '> second quote line',
    '', '---', '', '```ts', 'const x: number = 1;', '```', '',
    '| Name | Value |', '| --- | --- |', '| a | **1** |', '| b | 2 |', '',
    '- item one', '- item ![chart](https://example.com/c.png)', '',
    'See [docs](https://example.com) now.',
  ].join('\n');

  it('parses every block construct with heading levels and fence language', () => {
    const blocks = parseMarkdown(RICH);
    assert.deepEqual(blocks.map((b) => b.type), [
      'h', 'h', 'p', 'quote', 'hr', 'code', 'table', 'ul', 'p',
    ]);
    assert.equal(blocks[0].type === 'h' ? blocks[0].level : 0, 1);
    assert.equal(blocks[1].type === 'h' ? blocks[1].level : 0, 2);
    assert.equal(blocks[3].type === 'quote' ? blocks[3].text : '', 'quoted **bold** line second quote line');
    const code = blocks[5];
    assert.equal(code.type === 'code' ? code.lang : '', 'ts');
    assert.equal(code.type === 'code' ? code.text : '', 'const x: number = 1;');
    const table = blocks[6];
    assert.deepEqual(table.type === 'table' ? table.head : [], ['Name', 'Value']);
    assert.deepEqual(table.type === 'table' ? table.rows : [], [['a', '**1**'], ['b', '2']]);
  });

  it('marks italic/strike/image inline spans; snake_case stays plain', () => {
    const parts = parseInline('a *it* _it2_ ~~gone~~ ![alt](https://x/img.png) snake_case');
    assert.deepEqual(parts.filter((p) => p.italic).map((p) => p.text), ['it', 'it2']);
    assert.deepEqual(parts.filter((p) => p.strike).map((p) => p.text), ['gone']);
    const img = parts.find((p) => p.image !== undefined);
    assert.equal(img?.text, 'alt');
    assert.equal(img?.image, 'https://x/img.png');
    assert.equal(parts.map((p) => p.text).join(''), 'a it it2 gone alt snake_case');
    assert.ok(parts.filter((p) => p.text.includes('snake')).every((p) => !p.italic));
  });
});

describe('markdown safety (XSS stays inert text)', () => {
  it('raw HTML parses as literal paragraph text (renderer uses text nodes)', () => {
    const blocks = parseMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>');
    assert.deepEqual(blocks.map((b) => b.type), ['p', 'p']);
    assert.equal(blocks[0].type === 'p' ? blocks[0].text : '', '<script>alert(1)</script>');
    assert.equal(blocks[1].type === 'p' ? blocks[1].text : '', '<img src=x onerror=alert(2)>');
  });

  it('unsafe link/image schemes have no usable href/src', () => {
    assert.equal(safeLinkHref('https://example.com/a'), 'https://example.com/a');
    assert.equal(safeLinkHref('mailto:a@example.com'), 'mailto:a@example.com');
    assert.equal(safeLinkHref('javascript:alert(1)'), null);
    assert.equal(safeLinkHref('JaVaScRiPt:alert(1)'), null);
    assert.equal(safeLinkHref('data:text/html,<script>1</script>'), null);
    assert.equal(safeLinkHref('//evil.example/x'), null);
    assert.equal(safeImageSrc('https://example.com/i.png'), 'https://example.com/i.png');
    assert.equal(safeImageSrc('javascript:alert(1)'), null);
    assert.equal(safeImageSrc('data:image/svg+xml,<svg onload=alert(1)>'), null);
    const parts = parseInline('[x](javascript:alert(1)) ![y](javascript:alert(2))');
    assert.equal(safeLinkHref(parts.find((p) => p.link)?.link ?? ''), null);
    assert.equal(safeImageSrc(parts.find((p) => p.image !== undefined)?.image ?? ''), null);
  });
});
