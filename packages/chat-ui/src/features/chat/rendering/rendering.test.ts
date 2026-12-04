import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownContent from './MarkdownContent';
import MathMarkdown from './MathMarkdown';
import { prepareMarkdown } from './prepareMarkdown';
import { tableCSV, tableTSV } from './tableExport';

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
