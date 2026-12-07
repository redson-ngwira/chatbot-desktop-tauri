// Checkpoint fixtures (D3 phase 3, S5-3/S5-4/S5-5): section and
// total caps (8500 / 4 / 34000 / 18%), completeness flags, the
// through invariant, synthesis precedence, and projection-never-
// deletion (source turns byte-identical after building).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn, TaskCheckpoint } from '../record/schema.ts';
import {
  buildDeterministicCheckpoint,
  checkpointArchiveText,
  validateCheckpoint,
} from './checkpoint.ts';

function fixture(content: string): SessionTurn[] {
  return [
    { role: 'user', content: 'start the task' },
    {
      role: 'assistant',
      content: '',
      calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.ts"}' }],
    },
    { role: 'tool', toolId: 'c1', content },
    { role: 'assistant', content: 'working' },
  ];
}

describe('buildDeterministicCheckpoint', () => {
  it('small archive is complete, generation defaults to through', () => {
    const cp = buildDeterministicCheckpoint(fixture('small file'), 4, {
      wireBudgetBytes: 148_000,
    });
    assert.equal(cp.through, 4);
    assert.equal(cp.complete, true);
    assert.equal(cp.generation, 4);
    assert.ok((cp.text ?? '').includes('small file'));
    assert.ok((cp.sections?.length ?? 0) <= 4);
  });

  it('huge archived turn clips: complete:false with reason, caps hold', () => {
    const wire = 148_000;
    const cp = buildDeterministicCheckpoint(fixture('b'.repeat(60_000)), 4, {
      wireBudgetBytes: wire,
    });
    assert.equal(cp.complete, false);
    assert.ok((cp.reason ?? '').includes('section-clipped'));
    for (const section of cp.sections ?? []) {
      assert.ok(new TextEncoder().encode(section.text).length <= 8_500);
    }
    // 18% of 148000 = 26640 is stricter than the 34000 total here.
    assert.ok(new TextEncoder().encode(cp.text ?? '').length <= 26_640);
  });

  it('through pointing at a tool turn is rejected', () => {
    const turns = fixture('x');
    let caught: unknown = null;
    try {
      buildDeterministicCheckpoint(turns, 3, { wireBudgetBytes: 148_000 });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof RangeError);
    const issues = validateCheckpoint(
      { through: 3, complete: true },
      turns,
    );
    assert.ok(issues.some((i) => i.includes('through invariant')));
  });

  it('building never mutates source turns', () => {
    const turns = fixture('b'.repeat(60_000));
    const before = JSON.stringify(turns);
    buildDeterministicCheckpoint(turns, 4, { wireBudgetBytes: 148_000 });
    assert.equal(JSON.stringify(turns), before);
  });
});

describe('validateCheckpoint + precedence', () => {
  it('synthesis replaces checkpoint text in the archive slot', () => {
    const cp: TaskCheckpoint = {
      through: 2,
      complete: true,
      text: 'deterministic',
      synthesis: { through: 2, text: 'synthesised' },
    };
    assert.equal(checkpointArchiveText(cp), 'synthesised');
  });

  it('flags oversize sections, section-count breach, reasonless incompleteness', () => {
    const turns = fixture('x');
    const issues = validateCheckpoint(
      {
        through: 2,
        complete: false,
        sections: Array.from({ length: 5 }, (_, i) => ({
          label: `S${i}`,
          text: 'y'.repeat(9_000),
        })),
      },
      turns,
    );
    assert.ok(issues.some((i) => i.includes('exceed 4')));
    assert.ok(issues.some((i) => i.includes('8500')));
    assert.ok(issues.some((i) => i.includes('without reason')));
  });
});
