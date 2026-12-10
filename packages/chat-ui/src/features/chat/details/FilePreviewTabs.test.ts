import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FilePreviewTabs, { previewTabNextIndex } from './FilePreviewTabs';

describe('one-response preview tab strip (A-21c)', () => {
  it('maps Arrow/Home/End with wrap-around and ignores other keys', () => {
    expect(previewTabNextIndex('ArrowRight', 0, 3)).toBe(1);
    expect(previewTabNextIndex('ArrowRight', 2, 3)).toBe(0);
    expect(previewTabNextIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(previewTabNextIndex('ArrowLeft', 2, 3)).toBe(1);
    expect(previewTabNextIndex('Home', 2, 3)).toBe(0);
    expect(previewTabNextIndex('End', 0, 3)).toBe(2);
    expect(previewTabNextIndex('Enter', 1, 3)).toBeUndefined();
    expect(previewTabNextIndex('ArrowDown', 1, 3)).toBeUndefined();
  });

  it('renders a roving-tabindex tablist for controlled hosts', () => {
    const html = renderToStaticMarkup(
      createElement(FilePreviewTabs, {
        files: [
          { id: 'due-date', name: 'due_date.py' },
          { id: 'report', name: 'report.md' },
        ],
        active: 'report',
        onSelect: () => undefined,
        panelId: 'response-file-panel',
        idPrefix: 'response-tab',
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('id="response-tab-report"');
    expect(html).toContain('aria-controls="response-file-panel"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('report.md');
  });

  it('renders nothing for a single file (strip is for >1 deliverables)', () => {
    const html = renderToStaticMarkup(
      createElement(FilePreviewTabs, {
        files: [{ id: 'only', name: 'only.txt' }],
        active: 'only',
        onSelect: () => undefined,
      }),
    );
    expect(html).toBe('');
  });
});
