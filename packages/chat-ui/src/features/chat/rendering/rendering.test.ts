import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownContent from './MarkdownContent';
import MathMarkdown from './MathMarkdown';
import { prepareMarkdown } from './prepareMarkdown';
import { tableCSV, tableTSV } from './tableExport';
import {
  IMAGE_ALLOWLIST_RULE,
  IMAGE_PLACEHOLDER_TEXT,
  imageAllowlistVerdict,
  safeChatImageURL,
} from './InlineImage';
import { mermaidSourceWithinBounds } from './MermaidDiagram';

function render(content: string, props: Partial<Parameters<typeof MarkdownContent>[0]> = {}) {
  return renderToStaticMarkup(createElement(MarkdownContent, { content, ...props }));
}
describe('response rendering', () => {
  it('renders explicit math without treating prices as equations', () => {
    const html = renderToStaticMarkup(
      createElement(MathMarkdown, {
        children: prepareMarkdown(
          'Cost $20 to $30. Inline \\(x^2\\).\n\n\\[\\frac{1}{2}\\]\n\n$$\ny = x + 1\n$$',
        ).text,
      }),
    );
    expect(html).toContain('Cost $20 to $30.');
    expect(html.match(/class="katex"/g)).toHaveLength(3);
    expect(html).toContain('katex-mathml');
    expect(html).not.toContain('katex-error');
  });
  it('bounds math rendering and refuses trusted HTML commands', () => {
    const renderMath = (children: string) =>
      renderToStaticMarkup(createElement(MathMarkdown, { children }));
    expect(renderMath('$$' + 'x'.repeat(9000) + '$$')).toContain('math-source');
    expect(renderMath('$$' + 'x'.repeat(9000) + '$$')).not.toContain('class=\"katex\"');
    expect(renderMath('$$\\href{javascript:alert(1)}{click}$$')).not.toContain(
      'href=\"javascript:',
    );
  });
  it('leaves math markers in fenced and inline code untouched', () => {
    const content =
      '`\\(literal\\)`\n\n~~~python\nvalue = "\\[x\\]"\n~~~\n\n```js\nconst partial = "\\(x\\)"';
    expect(prepareMarkdown(content).text).toBe(content);
    expect(render(content, { streaming: true })).not.toContain('class="katex"');
  });
  it('keeps incomplete code readable and avoids highlighting until completion', () => {
    const content = '```js\nconst partial = "hello";';
    const html = render(content, { streaming: true });
    expect(html).toContain('Receiving code');
    expect(html).not.toContain('hljs-keyword');
    expect(html).toContain('disabled=""');
    expect(render(content + '\n```')).toContain('hljs-keyword');
  });
  it('renders usable tables without enabling raw HTML or trusted math commands', () => {
    const html = render(
      '| Name | Value |\n| --- | --- |\n| A | 1 |\n\n<img src=x onerror=alert(1)>\n\n\\(\\href{javascript:alert(1)}{click}\\)',
    );
    expect(html).toContain('aria-label="Response table"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('Download table as CSV');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
  });
  it('places only valid provider citations and preserves positions after math normalization', () => {
    const content = '\\[x^2\\]\n\n🌍 This claim has evidence.';
    const startIndex = content.indexOf('This');
    const url = 'https://example.com/research';
    const html = render(content, {
      sources: [
        { url, title: 'Evidence' },
        { url: 'javascript:alert(1)', title: 'Unsafe' },
      ],
      citations: [
        { url, startIndex, endIndex: content.length },
        { url, startIndex, endIndex: content.length },
        { url, startIndex: 0, endIndex: 999 },
      ],
    });
    expect(html.match(/class="citation-link"/g)).toHaveLength(1);
    expect(html).toContain('Source 1: Evidence');
    expect(render(content, { sources: [{ url, title: 'Evidence' }] })).not.toContain(
      'citation-link',
    );
    expect(
      render('```js\nconst a = 1;\n```', {
        sources: [{ url, title: 'Evidence' }],
        citations: [{ url, startIndex: 0, endIndex: 10 }],
      }),
    ).not.toContain('citation-link');
  });
  it('does not add a redundant badge when a cited block already links to its source', () => {
    const content = 'See [the source](https://example.com).';
    expect(
      render(content, {
        sources: [{ url: 'https://example.com', title: 'Source' }],
        citations: [{ url: 'https://example.com', startIndex: 0, endIndex: content.length }],
      }),
    ).not.toContain('citation-link');
  });
  it('gates markdown images with the A-21(b) allowlist verbatim (G-28)', () => {
    const hex32 = '0123456789abcdef0123456789abcdef';
    const upper32 = '0123456789ABCDEF0123456789ABCDEF';
    expect(IMAGE_ALLOWLIST_RULE).toContain('/api/uploads/<32-hex>(/thumbnail)?');
    expect(safeChatImageURL(`/api/uploads/${hex32}`)).toBe(`/api/uploads/${hex32}`);
    expect(safeChatImageURL(`/api/uploads/${upper32}/thumbnail`)).toBe(
      `/api/uploads/${upper32}/thumbnail`,
    );
    expect(safeChatImageURL('https://example.com/a.png?x=1')).toBe('https://example.com/a.png?x=1');
    expect(safeChatImageURL('/api/uploads/abc123')).toBeUndefined();
    expect(safeChatImageURL(`/api/uploads/${hex32}/full`)).toBeUndefined();
    expect(safeChatImageURL('https://user:pass@example.com/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://192.168.1.5/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://[::1]/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://localhost:5174/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://printer.local/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://service.internal/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://nas.lan/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://svc.corp/a.png')).toBeUndefined();
    expect(safeChatImageURL('https://intranet/a.png')).toBeUndefined();
    expect(safeChatImageURL('http://example.com/a.png')).toBeUndefined();
    expect(safeChatImageURL('//example.com/a.png')).toBeUndefined();
    expect(safeChatImageURL('data:image/png;base64,AAAA')).toBeUndefined();
    expect(safeChatImageURL(`https://example.com/${'a'.repeat(4100)}.png`)).toBeUndefined();
    expect(safeChatImageURL(' https://example.com/a.png')).toBeUndefined();
    expect(imageAllowlistVerdict('http://example.com/a.png').reason.length).toBeGreaterThan(0);

    const rejected = render('![secret chart](https://192.168.0.9/chart.png)');
    expect(rejected).toContain(IMAGE_PLACEHOLDER_TEXT);
    expect(rejected).not.toContain('192.168.0.9');
    const allowed = render('![chart](https://example.com/chart.png)');
    expect(allowed).toContain('https://example.com/chart.png');
    expect(allowed).not.toContain(IMAGE_PLACEHOLDER_TEXT);
  });
  it('renders mermaid only for completed, in-bounds fences (C-36)', () => {
    const fence = '```mermaid\ngraph TD\n  A-->B\n```';
    const streaming = render(fence, { streaming: true });
    expect(streaming).not.toContain('Rendering diagram');
    expect(streaming).toContain('A--&gt;B');
    const completed = render(fence);
    expect(completed).toContain('Rendering diagram');
    expect(completed).toContain('A--&gt;B');
    const huge = '```mermaid\n' + 'graph TD\nA-->B\n'.repeat(800) + '```';
    const oversized = render(huge);
    expect(oversized).toContain('Diagram too large to render');
    expect(mermaidSourceWithinBounds('graph TD\nA-->B')).toBe(true);
    expect(mermaidSourceWithinBounds('')).toBe(false);
    expect(mermaidSourceWithinBounds('x'.repeat(10_001))).toBe(false);
    expect(mermaidSourceWithinBounds(Array(301).fill('x').join('\n'))).toBe(false);
  });
  it('exports spreadsheet-safe clipboard cells', () => {
    expect(tableTSV([['=formula', 'a\tb\nc']])).toBe("'=formula\ta b c");
  });
  it('escapes CSV cells and prevents formula execution in spreadsheet exports', () => {
    expect(
      tableCSV([
        ['Heading', 'Value'],
        ['a,"b', '=SUM(A1:A2)'],
        ['line\nbreak', '  @command'],
      ]),
    ).toBe('"Heading","Value"\r\n"a,""b","\'=SUM(A1:A2)"\r\n"line\nbreak","\'  @command"');
  });
});
