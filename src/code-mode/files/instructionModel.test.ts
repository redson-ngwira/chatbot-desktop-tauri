// Instruction state derivation (F-09/F-17 loaded-detail): states in
// place, scope grouping with precedence order, conditional notice
// pattern, loaded count, exact-text candidates.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  conditionalNotice, deriveFromContext, deriveInstructionSources,
  exactTextCandidates, groupByScope, instructionStateLabel, loadedCount,
} from './instructionModel.ts';

describe('instruction derivation (F-17)', () => {
  it('renders bridge sources as loaded workspace instructions', () => {
    const views = deriveFromContext({
      sources: [{ path: 'AGENTS.md', text: 'rules', truncated: false }],
      notices: [],
    });
    assert.equal(views.length, 1);
    assert.equal(views[0]?.scope, 'workspace');
    assert.equal(views[0]?.state, 'loaded');
    assert.equal(views[0] && instructionStateLabel(views[0]), 'Loaded');
    assert.equal(loadedCount(views), 1);
  });

  it('disabled-by-you renders skipped with the verbatim reason', () => {
    const views = deriveInstructionSources(
      [{ path: 'AGENTS.md', text: 'rules', truncated: false }],
      { 'AGENTS.md': { enabled: false } },
    );
    assert.equal(views[0]?.state, 'skipped');
    assert.equal(views[0]?.reason, 'skipped — disabled by you');
    assert.equal(loadedCount(views), 0);
    assert.deepEqual(exactTextCandidates(views), []);
  });

  it('keeps producer auth-needed and failed states in place', () => {
    const views = deriveInstructionSources([
      { path: 'mcp.json', text: '', truncated: false, kind: 'mcp', scope: 'global', state: 'auth-needed', reason: 'token expired' },
      { path: 'hook.sh', text: '', truncated: false, kind: 'hook', scope: 'task', state: 'failed', reason: 'exit 2: bad syntax' },
    ]);
    assert.equal(views[0] && instructionStateLabel(views[0]), 'Needs authentication');
    assert.equal(views[1] && instructionStateLabel(views[1]), 'exit 2: bad syntax');
  });

  it('groups by scope in global/workspace/task precedence order', () => {
    const views = deriveInstructionSources([
      { path: 'task.md', text: 't', truncated: false, scope: 'task' },
      { path: 'ws.md', text: 'w', truncated: false, scope: 'workspace' },
      { path: 'glob.md', text: 'g', truncated: false, scope: 'global' },
    ]);
    assert.deepEqual(groupByScope(views).map((g) => g.scope), ['global', 'workspace', 'task']);
  });

  it('detects conditional paths globs from source text', () => {
    const views = deriveInstructionSources([
      { path: 'AGENTS.md', text: '---\npaths: "src/**"\n---\nrules', truncated: false },
    ]);
    assert.deepEqual(views[0]?.conditionalPaths, ['src/**']);
    // Unmatched conditional rules show no notice and cost zero context.
    assert.equal(conditionalNotice(views), null);
  });

  it('prints the conditional notice verbatim pattern when applied', () => {
    const views = deriveInstructionSources([
      { path: 'AGENTS.md', text: 'rules', truncated: false, conditionalPaths: ['src/**'], conditionalApplied: true },
    ]);
    assert.equal(conditionalNotice(views), 'Conditional rules applied: src/**');
    assert.equal(
      conditionalNotice([], ['Conditional rules applied: docs/**']),
      'Conditional rules applied: docs/**',
    );
  });

  it('exact-text candidates are loaded sources only', () => {
    const views = deriveInstructionSources([
      { path: 'a.md', text: 'A', truncated: false },
      { path: 'b.md', text: 'B', truncated: false, state: 'skipped' },
      { path: 'c.md', text: 'C', truncated: false, state: 'auth-needed' },
    ]);
    assert.deepEqual(exactTextCandidates(views), [{ path: 'a.md', text: 'A' }]);
  });
});
