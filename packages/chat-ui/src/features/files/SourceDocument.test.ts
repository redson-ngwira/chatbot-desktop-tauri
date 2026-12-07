import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SourceDocument, { type SourceSuggestion } from './SourceDocument';
import HighlightedCode from '../chat/HighlightedCode';

describe('line-suggest-a-change seam (A-21c)', () => {
  it('offers per-line suggest buttons for sources of at most 1500 lines', () => {
    const suggestions: SourceSuggestion[] = [];
    const html = renderToStaticMarkup(
      createElement(SourceDocument, {
        text: 'const a = 1;\nconst b = 2;',
        highlighted: null,
        filename: 'main.ts',
        language: 'typescript',
        onSuggest: (suggestion) => suggestions.push(suggestion),
      }),
    );
    expect(html).toContain('Suggest a change at line 1');
    expect(html).toContain('Suggest a change at line 2');
    expect(suggestions).toEqual([]);
  });

  it('does not offer line suggestions past the 1500-line bound', () => {
    const text = Array.from({ length: 1501 }, (_, i) => `line ${i + 1}`).join('\n');
    const html = renderToStaticMarkup(
      createElement(SourceDocument, {
        text,
        highlighted: null,
        filename: 'big.ts',
        language: 'typescript',
        onSuggest: () => undefined,
      }),
    );
    expect(html).not.toContain('Suggest a change at line');
  });

  it('keeps the seam reachable through HighlightedCode file previews', () => {
    const html = renderToStaticMarkup(
      createElement(HighlightedCode, {
        text: 'print("hi")',
        language: 'python',
        filename: 'run.py',
        filePreview: true,
        onSuggest: () => undefined,
      }),
    );
    expect(html).toContain('Suggest a change at line 1');
  });
});
