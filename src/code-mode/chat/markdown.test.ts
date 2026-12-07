import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseInline, parseMarkdown } from './markdown.ts';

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
