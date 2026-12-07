// Skills catalogue fixtures (P8-7): omission-before-truncation with
// named omissions, policy-gated rendering (listed != loadable),
// retire-loudly entries, digest sensitivity to policy/membership.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SkillSummary } from '../../bridge/shapes/extensions.ts';
import {
  foldSkillsIntoChainDigest,
  renderSkillsCatalogue,
  retireLoudly,
  skillsCatalogueDigest,
} from './skillsCatalog.ts';

function skill(
  name: string,
  scope: SkillSummary['scope'],
  overrides: Partial<SkillSummary['policy']> = {},
  description = `${name} description`,
): SkillSummary {
  return {
    name,
    description,
    path: `/skills/${name}/SKILL.md`,
    scope,
    policy: {
      allowImplicitInvocation: overrides.allowImplicitInvocation ?? true,
      modelInvocable: overrides.modelInvocable ?? true,
      userInvocable: overrides.userInvocable ?? true,
    },
  };
}

describe('skills catalogue rendering (P8-7)', () => {
  it('policy-excluded skills are named omissions, never rendered', () => {
    const skills = [
      skill('visible', 'project'),
      skill('user-only', 'project', { modelInvocable: false }),
      skill('quiet', 'user', { allowImplicitInvocation: false }),
    ];
    const render = renderSkillsCatalogue(skills, 4096);
    assert.ok(render.text.includes('visible'));
    assert.ok(!render.text.includes('user-only'));
    const reasons = render.omitted.map((o) => `${o.name}:${o.reason}`).sort();
    assert.deepEqual(reasons, ['quiet:policy', 'user-only:policy']);
    assert.equal(render.included.length, 1);
  });

  it('drops whole broader entries before truncating the specific one', () => {
    const skills = [
      skill('proj', 'project', {}, 'p'.repeat(40)),
      skill('usr', 'user', {}, 'u'.repeat(40)),
      skill('bund', 'bundled', {}, 'b'.repeat(40)),
    ];
    const render = renderSkillsCatalogue(skills, 120);
    assert.ok(render.text.includes('proj'));
    assert.ok(!render.text.includes('bund'), 'broadest drops first');
    assert.ok(render.omitted.some((o) => o.name === 'bund' && o.reason === 'budget'));
    assert.equal(render.truncated, false, 'no truncation while dropping suffices');
    // A lone oversized entry truncates only as last resort.
    const lone = renderSkillsCatalogue([skill('big', 'project', {}, 'x'.repeat(500))], 120);
    assert.equal(lone.truncated, true);
    assert.ok(lone.bytes <= 120);
  });
});

describe('retire-loudly + digest (P8-7)', () => {
  it('removed and fully non-invocable skills retire explicitly', () => {
    const before = [skill('gone', 'project'), skill('locked', 'user'), skill('kept', 'bundled')];
    const after = [
      skill('locked', 'user', { modelInvocable: false, userInvocable: false }),
      skill('kept', 'bundled'),
    ];
    const retired = retireLoudly(before, after);
    assert.deepEqual(
      retired.map((r) => `${r.name}:${r.reason}`).sort(),
      ['gone:removed', 'locked:non-invocable'],
    );
    assert.equal(retireLoudly(before, []).length, 3, 'empty catalogue retires all');
  });

  it('digest changes on policy flip and folds into the chain digest', async () => {
    const base = [skill('a', 'project')];
    const flipped = [skill('a', 'project', { allowImplicitInvocation: false })];
    const d1 = await skillsCatalogueDigest(base);
    const d2 = await skillsCatalogueDigest(flipped);
    assert.notEqual(d1, d2);
    assert.equal(await skillsCatalogueDigest(base), d1, 'stable for equal snapshots');
    const folded = await foldSkillsIntoChainDigest('chain0', d1);
    assert.ok(/^[0-9a-f]{64}$/.test(folded), 'sha-256 hex digest');
    assert.notEqual(folded, await foldSkillsIntoChainDigest(null, d1));
  });
});
