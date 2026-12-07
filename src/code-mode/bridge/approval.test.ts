import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildApprovalPrompt, type ApprovalOption } from './approval.ts';

function labels(options: ApprovalOption[]): string[] {
  return options.map((o) => o.label);
}

describe('buildApprovalPrompt goldens (B-F3/V-10)', () => {
  it('pins the four option literals and their decision mapping for edits', () => {
    const prompt = buildApprovalPrompt({ tool: 'stage_document', kind: 'edit', path: 'src/a.ts' });
    assert.equal(prompt.prompt, 'Stage an edit to src/a.ts?');
    assert.deepEqual(labels(prompt.options), [
      'Approve once',
      'Approve for this path or program',
      'Decline with reason',
      'Skip',
    ]);
    assert.deepEqual(
      prompt.options.map((o) => o.id),
      ['approve-once', 'scoped-grant', 'decline-with-reason', 'skip'],
    );
    assert.deepEqual(
      prompt.options.map((o) => o.decision),
      ['once', 'always', 'decline', null],
    );
    assert.deepEqual(
      prompt.options.map((o) => o.requiresReason),
      [false, false, true, false],
    );
    assert.ok(prompt.detail.includes('not applied to disk'));
  });

  it('labels checks with program and argv prefix', () => {
    const prompt = buildApprovalPrompt({
      tool: 'run_project_command',
      kind: 'check',
      program: '/usr/bin/cargo',
      argsPrefix: ['test'],
    });
    assert.equal(prompt.prompt, 'Run /usr/bin/cargo test?');
    assert.deepEqual(labels(prompt.options), [
      'Approve once',
      'Approve for this path or program',
      'Decline with reason',
      'Skip',
    ]);
    assert.equal(prompt.options[1]?.decision, 'always');
  });

  it('omits the scoped grant for reads (no grant key exists)', () => {
    const prompt = buildApprovalPrompt({ tool: 'list_files', kind: 'read' });
    assert.equal(prompt.prompt, 'Run list_files?');
    assert.deepEqual(labels(prompt.options), [
      'Approve once',
      'Decline with reason',
      'Skip',
    ]);
    assert.equal(prompt.options[0]?.decision, 'once');
    assert.equal(prompt.options[2]?.decision, null);
  });

  it('falls back to generic targets when path/program are absent', () => {
    assert.equal(
      buildApprovalPrompt({ tool: 'stage_document', kind: 'edit' }).prompt,
      'Stage an edit to a file?',
    );
    assert.equal(
      buildApprovalPrompt({ tool: 'run_project_command', kind: 'check' }).prompt,
      'Run run_project_command?',
    );
  });
});
