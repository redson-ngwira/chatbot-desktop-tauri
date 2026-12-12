import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PLAN_BUILD_LABELS, planBuildPrompt, planBuildSource } from './planBuild.ts';

describe('planBuildPrompt', () => {
  const plan = { title: '  MT5 strategy  ', summary: '  Implement the risk manager.  ' };

  it('gives each Build action a distinct, real prompt', () => {
    const build = planBuildPrompt(plan, 'build');
    const local = planBuildPrompt(plan, 'local');
    const parallel = planBuildPrompt(plan, 'parallel');
    const core = 'Implement the plan as specified below; it is attached for your reference. '
      + 'Do NOT edit the plan document itself. Track progress with todo_write: mark each to-do '
      + 'in-progress when you start it and completed when it is done.';
    assert.equal(build, `Build this plan: MT5 strategy\n\n${core}\n\nImplement the risk manager.`);
    assert.equal(local, `Build this plan locally: MT5 strategy\n\n${core}\n\nImplement the risk manager.`);
    assert.equal(parallel, `Build this plan in parallel: MT5 strategy\n\n${core}`
      + '\n\nBuild in parallel: delegate independent to-dos to separate task subagents concurrently, '
      + 'and keep dependent steps in order.\n\nImplement the risk manager.');
    assert.equal(new Set([build, local, parallel]).size, 3);
  });

  it('omits the summary section when the plan has none', () => {
    assert.equal(planBuildPrompt({ title: 'Plan', summary: '   ' }, 'build'), 'Build this plan: Plan');
  });

  it('falls back to a named title when the plan title is blank', () => {
    assert.equal(planBuildPrompt({ title: '', summary: '' }, 'build'), 'Build this plan: Untitled plan');
  });

  it('labels all three menu actions', () => {
    assert.deepEqual(PLAN_BUILD_LABELS, {
      build: 'Build', local: 'Build Locally', parallel: 'Build in Parallel',
    });
  });

  it('uses the real title for a swapped Created Plan fixture', () => {
    assert.deepEqual(planBuildSource({ title: 'Created Plan', summary: 'MT5 plan' }), {
      title: 'MT5 plan', summary: '',
    });
    assert.deepEqual(planBuildSource({ title: 'My plan', summary: 'Details' }), {
      title: 'My plan', summary: 'Details',
    });
  });
});
