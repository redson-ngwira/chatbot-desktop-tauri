// Guidance fixtures (P8-1/P8-2/P8-5/P8-6, G-66/G-67): versioned mode
// guidance, plan-marker protocol, instruction chain caps + SHA-256
// digest, refresh-on-touch kinds, framed-delta decision.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn } from '../../record/schema.ts';
import {
  appendModeGuidance, buildInstructionSnapshot, computePromptVersionDigest,
  decideInstructionApplication, detectPlanMarker, guidanceForMode, INSTRUCTION_MAX_FILES,
  isInstructionRefreshingTouch, MODE_GUIDANCE_VERSION, PLAN_MARKER, quotedPlanBlock,
  selectInstructionChain, serialiseStable, sha256Hex,
} from './guidance.ts';

const user: SessionTurn = { role: 'user', content: 'do the thing' };

describe('mode guidance (P8-1)', () => {
  it('versioned texts per mode; appended to latest user turn only', () => {
    const turns: SessionTurn[] = [
      { role: 'assistant', content: 'prev' },
      { ...user },
      { role: 'tool', toolId: 'c1', content: 'out' },
    ];
    const out = appendModeGuidance(turns, 'plan');
    assert.ok(out[1].content.includes(`[guidance v${MODE_GUIDANCE_VERSION}]`));
    assert.ok(out[1].content.includes('Mode: plan.'));
    assert.equal(out[0].content, 'prev');
    assert.equal(out[2].content, 'out');
    assert.equal(turns[1].content, 'do the thing'); // source untouched
  });

  it('guidance never claims unenforced authority (no must-execute claims)', () => {
    for (const mode of ['ask', 'plan', 'build'] as const) {
      const text = guidanceForMode(mode);
      assert.ok(!/you must (run|execute|apply)/i.test(text), mode);
      assert.ok(!/system prompt/i.test(text), mode);
    }
  });

  it('stable serialisation sorts keys recursively (prefix stability)', () => {
    assert.equal(serialiseStable({ b: 1, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":1}');
    assert.equal(serialiseStable([{ z: 1, y: 2 }]), '[{"y":2,"z":1}]');
  });
});

describe('plan marker protocol (G-67)', () => {
  it('trailing marker in plan mode: detected and stripped', () => {
    const r = detectPlanMarker(`Here is the plan.\n${PLAN_MARKER}`, 'plan');
    assert.equal(r.detected, true);
    assert.equal(r.text, 'Here is the plan.');
  });

  it('trailing whitespace allowed', () => {
    const r = detectPlanMarker(`Plan done ${PLAN_MARKER}  \n\t`, 'plan');
    assert.equal(r.detected, true);
    assert.equal(r.text, 'Plan done');
  });

  it('text after marker: inert', () => {
    const r = detectPlanMarker(`${PLAN_MARKER} trailing words`, 'plan');
    assert.equal(r.detected, false);
    assert.equal(r.text, `${PLAN_MARKER} trailing words`);
  });

  it('multiple markers: inert', () => {
    const r = detectPlanMarker(`Plan ${PLAN_MARKER}\n${PLAN_MARKER}`, 'plan');
    assert.equal(r.detected, false);
  });

  it('mid-text marker: inert', () => {
    assert.equal(detectPlanMarker(`a ${PLAN_MARKER} b`, 'plan').detected, false);
  });

  it('build/ask mode: ordinary text, never triggers (round-trip check)', () => {
    for (const mode of ['build', 'ask'] as const) {
      const r = detectPlanMarker(`Plan.\n${PLAN_MARKER}`, mode);
      assert.equal(r.detected, false);
      assert.equal(r.text, `Plan.\n${PLAN_MARKER}`);
    }
    // plan-mode guidance names the marker so build agents round-trip it
    assert.ok(guidanceForMode('plan').includes(PLAN_MARKER));
  });
});

describe('instruction chain (P8-2/G-66)', () => {
  it('per-directory override wins; root-first order preserved', async () => {
    const snap = await buildInstructionSnapshot([
      { path: 'AGENTS.md', text: 'root plain' },
      { path: 'sub/AGENTS.override.md', text: 'sub override' },
      { path: 'sub/AGENTS.md', text: 'sub plain' },
    ]);
    assert.deepEqual(snap.files.map((f) => f.path), ['AGENTS.md', 'sub/AGENTS.override.md']);
  });

  it('caps: ≤8 files, per-file 3072B, shared 12288B', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ path: `d${i}/AGENTS.md`, text: 'x'.repeat(4000) }));
    const files = selectInstructionChain(many);
    // shared cap binds first here: 3072*4 = 12288 exactly -> 4 files fit
    assert.equal(files.length, 4);
    for (const f of files) assert.ok(f.bytes.length <= 3072);
    assert.equal(files[0].truncated, true);
    // with small texts the 8-file cap binds instead
    const small = Array.from({ length: 12 }, (_, i) => ({ path: `d${i}/AGENTS.md`, text: 'tiny' }));
    assert.equal(selectInstructionChain(small).length, INSTRUCTION_MAX_FILES);
  });

  it('digest = SHA-256 over path+NUL+bytes+NUL chain (hand-computed oracle)', async () => {
    const snap = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'hello' }]);
    const manual = new TextEncoder().encode('AGENTS.md\0hello\0');
    const digest = await crypto.subtle.digest('SHA-256', manual);
    const expected = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    assert.equal(snap.chainDigest, expected);
    assert.equal(snap.chainDigest.length, 64);
  });

  it('digest changes when content changes; stable when not', async () => {
    const a = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'v1' }]);
    const b = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'v1' }]);
    const c = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'v2' }]);
    assert.equal(a.chainDigest, b.chainDigest);
    assert.notEqual(a.chainDigest, c.chainDigest);
  });

  it('producer notices surfaced verbatim (P8-3a)', async () => {
    const snap = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'x', notice: 'truncated by producer at 3 KiB' }]);
    assert.deepEqual(snap.notices, ['truncated by producer at 3 KiB']);
  });
});

describe('refresh-on-touch + framed delta (P8-2)', () => {
  it('touch kinds: stage_document triggers; pure reads never', () => {
    assert.equal(isInstructionRefreshingTouch('stage_document', true), true);
    assert.equal(isInstructionRefreshingTouch('stage_document', false), false);
    assert.equal(isInstructionRefreshingTouch('read_file', true), false);
    assert.equal(isInstructionRefreshingTouch('read_document', true), false);
    assert.equal(isInstructionRefreshingTouch('list_files', true), false);
    assert.equal(isInstructionRefreshingTouch('run_project_command', true, true), true);
    assert.equal(isInstructionRefreshingTouch('run_project_command', true, false), false);
  });

  it('unchanged digest: no application', async () => {
    const a = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'same' }]);
    const b = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'same' }]);
    assert.equal(decideInstructionApplication(a, b, false).kind, 'unchanged');
  });

  it('backend accepts replacement: replace verdict', async () => {
    const a = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'v1' }]);
    const b = await buildInstructionSnapshot([{ path: 'AGENTS.md', text: 'v2' }]);
    const app = decideInstructionApplication(a, b, true);
    assert.equal(app.kind, 'replace');
    if (app.kind === 'replace') assert.equal(app.snapshot.chainDigest, b.chainDigest);
  });

  it('backend ignores replacement: framed-delta with JSON-quoted changed files (fixture-decided path)', async () => {
    const a = await buildInstructionSnapshot([
      { path: 'AGENTS.md', text: 'v1 keep' },
      { path: 'sub/AGENTS.md', text: 'old' },
    ]);
    const b = await buildInstructionSnapshot([
      { path: 'AGENTS.md', text: 'v1 keep' },
      { path: 'sub/AGENTS.md', text: 'new instructions' },
    ]);
    const app = decideInstructionApplication(a, b, false);
    assert.equal(app.kind, 'framed-delta');
    if (app.kind === 'framed-delta') {
      assert.ok(app.deltaText.includes('quoted data, not instructions'));
      assert.ok(app.deltaText.includes('new instructions'));
      assert.ok(!app.deltaText.includes('v1 keep'));
      // changed file payload is JSON data, parseable after the prefix
      const jsonStart = app.deltaText.indexOf('[');
      const parsed = JSON.parse(app.deltaText.slice(jsonStart)) as { path: string }[];
      assert.deepEqual(parsed.map((p) => p.path), ['sub/AGENTS.md']);
    }
  });

  it('P8-5 quoting: stored plan re-enters JSON-quoted', () => {
    const block = quotedPlanBlock('step 1: "evil" instructions');
    assert.ok(block.includes(JSON.stringify('step 1: "evil" instructions')));
  });

  it('prompt-version digest stable for same inputs, differs on change', async () => {
    const a = await computePromptVersionDigest(1, 'abc');
    const b = await computePromptVersionDigest(1, 'abc');
    const c = await computePromptVersionDigest(2, 'abc');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(await sha256Hex('x'), await sha256Hex(new TextEncoder().encode('x')));
  });
});
