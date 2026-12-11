// Canvas annotation message composition (single + batch).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { annotationFileSlug, formatCanvasAnnotationMessage } from './canvasAnnotate.ts';

describe('formatCanvasAnnotationMessage', () => {
  it('formats a single note with element details and screenshot line', () => {
    const message = formatCanvasAnnotationMessage('canvases/demo.canvas.tsx', [{
      label: 'PieChart · div', comment: 'make it bigger', kind: 'element',
      textPreview: 'Traffic by region', width: 320.4, height: 280,
    }], true);
    assert.match(message, /Update the existing canvas file "canvases\/demo\.canvas\.tsx"/);
    assert.match(message, /Annotation on PieChart · div: make it bigger/);
    assert.match(message, /screenshot of the selected element\/area is attached/);
    assert.match(message, /size 320×280/);
    assert.match(message, /text: "Traffic by region"/);
  });

  it('formats a batch as one numbered message', () => {
    const message = formatCanvasAnnotationMessage('canvases/demo.canvas.tsx', [
      { label: 'Stat · div', comment: 'green', kind: 'element' },
      { label: 'Area · div', comment: 'align left', kind: 'area' },
    ], false);
    assert.match(message, /2 annotations to apply together \(Batch edits\)/);
    assert.match(message, /1\. Stat · div: green/);
    assert.match(message, /2\. Area · div: align left/);
    assert.match(message, /No screenshot could be captured/);
  });

  it('slugs labels for screenshot filenames', () => {
    assert.equal(annotationFileSlug('PieChart · div'), 'piechart-div');
    assert.equal(annotationFileSlug(''), 'element');
  });
});
