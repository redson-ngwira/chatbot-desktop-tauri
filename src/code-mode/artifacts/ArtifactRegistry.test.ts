// Registry fixtures (A-01/A-19/F12-T1): closed union, unknown-kind
// + unknown-status preservation (raw payload kept verbatim, never
// coerced, never dropped), version-regime wording (A-13).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ARTIFACT_KINDS, ARTIFACT_RENDERERS, artifactKindLabel, isKnownArtifactKind,
  normalizeArtifactRef, rendererIdForKind, versionRegimeForRef, versionRegimeWording,
} from './ArtifactRegistry.ts';

describe('closed union (F12-T1)', () => {
  it('is exactly the eight tasked kinds with no job/subagent variants', () => {
    assert.deepEqual([...ARTIFACT_KINDS], [
      'diff-bundle', 'plan', 'check', 'browser-inspection',
      'pr-handoff', 'todo-snapshot', 'walkthrough', 'media',
    ]);
    assert.equal(ARTIFACT_KINDS.includes('job' as never), false);
    assert.equal(ARTIFACT_KINDS.includes('subagent' as never), false);
    for (const kind of ARTIFACT_KINDS) {
      assert.equal(isKnownArtifactKind(kind), true);
      assert.equal(typeof ARTIFACT_RENDERERS[kind], 'string');
    }
  });

  it('labels unknown kinds verbatim and dispatches them generically', () => {
    assert.equal(artifactKindLabel('hologram-widget'), 'hologram-widget');
    assert.equal(rendererIdForKind('hologram-widget'), 'GenericArtifactCard');
    assert.equal(rendererIdForKind('media'), 'MediaArtifact');
    assert.equal(isKnownArtifactKind('job'), false);
    assert.equal(isKnownArtifactKind(undefined), false);
    assert.equal(isKnownArtifactKind(42), false);
  });
});

describe('unknown preservation (A-19/G-62)', () => {
  it('keeps an unknown kind + unknown status with its raw payload intact', () => {
    const raw = {
      id: 'art-9', kind: 'hologram-widget', status: 'shimmering',
      taskId: 'task-3', provenance: 'future-producer',
      payload: { levels: [1, 2], nested: { ok: true } },
    };
    const ref = normalizeArtifactRef(raw);
    assert.equal(ref.id, 'art-9');
    assert.equal(ref.kind, 'hologram-widget');
    assert.equal(ref.status, 'shimmering');
    assert.equal(ref.taskId, 'task-3');
    assert.deepEqual(ref.payload, raw.payload);
    assert.deepEqual(ref.raw, raw);
  });

  it('never coerces an unknown kind to the nearest known kind', () => {
    const ref = normalizeArtifactRef({ id: 'x', kind: 'diff-bundel', payload: { files: [] } });
    assert.equal(ref.kind, 'diff-bundel');
    assert.equal(isKnownArtifactKind(ref.kind), false);
    assert.equal(rendererIdForKind(ref.kind), 'GenericArtifactCard');
  });

  it('never throws and never drops on non-object or missing-kind input', () => {
    const a = normalizeArtifactRef(null);
    assert.equal(a.kind, 'unknown');
    assert.equal(a.payload, null);
    assert.equal(a.raw, null);
    const b = normalizeArtifactRef('just text');
    assert.equal(b.payload, 'just text');
    const c = normalizeArtifactRef({ id: 'no-kind', payload: { z: 1 } });
    assert.equal(c.kind, 'unknown');
    assert.deepEqual(c.payload, { z: 1 });
  });

  it('keeps known payloads by reference shape', () => {
    const payload = { media: { kind: 'image', mime: 'image/png', uploadId: 'a'.repeat(32) } };
    const ref = normalizeArtifactRef({ id: 'm1', kind: 'media', status: 'ready', payload });
    assert.equal(ref.kind, 'media');
    assert.equal(ref.status, 'ready');
    assert.deepEqual(ref.payload, payload);
  });
});

describe('version regimes (A-13/A-20)', () => {
  it('names all three regimes in words', () => {
    assert.equal(versionRegimeWording('message'), 'This artifact versions with the message.');
    assert.equal(versionRegimeWording('workspace'), 'This artifact versions with git/the journal.');
    assert.equal(versionRegimeWording('url'), 'This artifact versions with the URL.');
  });

  it('defaults per kind but honours an explicit regime, and refuses to guess unknown kinds', () => {
    const diff = normalizeArtifactRef({ id: 'd', kind: 'diff-bundle', payload: { files: [] } });
    assert.equal(versionRegimeForRef(diff), 'workspace');
    const urlMedia = normalizeArtifactRef({
      id: 'm', kind: 'media', versionRegime: 'url', payload: { media: { kind: 'image', mime: 'image/png' } },
    });
    assert.equal(versionRegimeForRef(urlMedia), 'url');
    const unknown = normalizeArtifactRef({ id: 'u', kind: 'future-thing', payload: {} });
    assert.equal(versionRegimeForRef(unknown), null);
  });
});
