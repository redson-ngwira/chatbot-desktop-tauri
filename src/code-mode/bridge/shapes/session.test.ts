import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  capabilityState,
  deriveModalityFlags,
  type CodingModel,
  type OriginInfo,
} from './catalog.ts';
import {
  hasPersistableRef,
  type DerivedTextProvenance,
  type ImagePart,
  type ToolReturnedImage,
} from './media.ts';
import type { PendingApproval, Turn } from './session.ts';

function keys(value: object): string[] {
  return Object.keys(value).sort();
}

describe('session/catalog/media fixtures (B-F2/B-C/B-M)', () => {
  it('string-content Turn round-trips; additive fields stay absent when unset', () => {
    const bare: Turn = { role: 'user', content: 'hello' };
    assert.deepEqual(keys(bare), ['content', 'role']);
    const full: Turn = {
      role: 'assistant', content: 'done',
      calls: [{ id: 'c1', name: 'list_files', arguments: '{}' }],
      reasoning: 'high', servedModel: 'model-x', fallbackFrom: 'model-y',
      trace: { state: 'interrupted' },
      attachments: [{ uploadId: 'u1', mime: 'image/png', width: 4, height: 4, detail: 'high' }],
    };
    assert.equal(full.reasoning, 'high');
    assert.equal(full.attachments?.[0]?.detail, 'high');
    const pending: PendingApproval = {
      callId: 'c1', tool: 'stage_document', kind: 'edit', prompt: 'p', detail: 'd',
    };
    assert.deepEqual(keys(pending), ['callId', 'detail', 'kind', 'prompt', 'tool']);
  });

  it('CodingModel keeps tri-state fields distinct (absent vs false vs [])', () => {
    const unknownTools: CodingModel = { id: 'm1' };
    const noTools: CodingModel = { id: 'm2', tools: false };
    assert.equal(capabilityState(unknownTools.tools), 'unknown');
    assert.equal(capabilityState(noTools.tools), 'unsupported');
    assert.equal(capabilityState(true), 'supported');
    const absentList = deriveModalityFlags({ id: 'm' });
    const emptyList = deriveModalityFlags({ id: 'm', inputModalities: [] });
    const imageList = deriveModalityFlags({ id: 'm', inputModalities: ['text', 'image'] });
    assert.equal(absentList.vision, undefined);
    assert.equal(emptyList.vision, false);
    assert.equal(imageList.vision, true);
    assert.equal(imageList.pdf, false);
  });

  it('catalog fixture carries provenance, pdfHandling, and accounting fields', () => {
    const model: CodingModel = {
      id: 'm', label: 'M', provider: 'p', providerLabel: 'P', description: 'd',
      contextWindow: 200000, maxContextWindow: 200000, maxOutputTokens: 8192,
      codingInputTokens: 190000, tools: true, configured: true,
      inputModalities: ['text', 'image', 'pdf'], outputModalities: ['text'],
      toolsWithImageInput: true, toolResultImages: false,
      limits: { maxImagesPerRequest: 20, maxImageBytes: 5242880 },
      imageTokens: {
        mode: 'patch-formula', patchPx: 32, multiplier: 1.2,
        patchBudgetByDetail: { high: 2500, original: 10000 },
      },
      detailLevels: ['low', 'high', 'original', 'auto'],
      promptCache: { mode: 'explicit', minTokens: 1024, appliesToModalities: true },
      fallbackRespectsModalities: true,
      provenance: {
        tools: { source: 'backend', verifiedAt: '2026-12-06' },
        pdfHandling: { source: 'backend', verifiedAt: '2026-12-06' },
        reasoningLevels: { source: 'backend', verifiedAt: '2026-12-06' },
      },
      pdfHandling: 'extract-only',
      reasoningLevels: ['low', 'high'], defaultReasoningLevel: 'high',
    };
    assert.equal(model.pdfHandling, 'extract-only');
    assert.equal(model.provenance?.tools?.verifiedAt, '2026-12-06');
    assert.equal(model.imageTokens?.patchBudgetByDetail?.original, 10000);
    assert.equal(deriveModalityFlags(model).maxImages, 20);
    const origin: OriginInfo = { origin: 'https://example.invalid', source: 'default', accountHash: 'h' };
    assert.deepEqual(keys(origin), ['accountHash', 'origin', 'source']);
  });

  it('media variants round-trip detail; persistable guard refuses blob refs', () => {
    const byUpload: ImagePart = { mime: 'image/png', uploadId: 'u1', detail: 'original' };
    const byUrl: ImagePart = { mime: 'image/jpeg', url: 'https://x/y.jpg', width: 10, height: 10 };
    const byBytes: ImagePart = { mime: 'image/png', bytes: 'AA==' };
    assert.equal(hasPersistableRef(byUpload), true);
    assert.equal(hasPersistableRef(byUrl), false);
    assert.equal(hasPersistableRef({ ...byUpload, url: 'blob:http://x/1' }), false);
    assert.equal(hasPersistableRef(byBytes), false);
    const derived: DerivedTextProvenance = {
      filename: 'doc.pdf', method: 'vlm-summary', truncated: true, costClass: 'metered',
      pageRange: { start: 0, end: 2 },
    };
    assert.equal(derived.method, 'vlm-summary');
    const toolImage: ToolReturnedImage = { type: 'image', data: 'AA==', mimeType: 'image/png' };
    assert.equal(toolImage.type, 'image');
  });
});
