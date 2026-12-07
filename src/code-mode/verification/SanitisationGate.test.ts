// Sanitisation-gate fixtures (V-24…V-27, B15): manifest stamps,
// OWASP exclusions, synthetic placeholders, planted-secret proof
// (rule match after allowlisting), sign-off gating, and the
// committed fixtures staying synthetic-only with hand-authored
// expectations the sanitizer never rewrites.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  RULESET_DATE, RULESET_OWNER, RULESET_VERSION, SYNTHETIC_FAULT_SCENARIOS,
  applyCapturePlaceholders, gateFixture, hasRealShapedSecret, matchScannerRules,
  plantedSecretTrips, sanitizeStoredString, scanExcludedData, signOffState,
  validateManifest, type FixtureManifest,
} from './SanitisationGate.ts';

const synthetic: FixtureManifest = {
  name: 'fault-reset', provenance: 'synthetic',
  rulesetVersion: RULESET_VERSION, rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
};

describe('manifest + stamp validation (V-24/V-25)', () => {
  it('a fully stamped synthetic manifest passes', () => {
    assert.deepEqual(validateManifest(synthetic), []);
    assert.equal(gateFixture(synthetic, 'clean body').committable, true);
  });

  it('missing version/date/owner are named issues', () => {
    const issues = validateManifest({ ...synthetic, rulesetVersion: '', rulesetDate: 'soon', owner: '' });
    assert.equal(issues.length, 3);
  });

  it('a stale ruleset version blocks until re-review (V-25)', () => {
    const verdict = gateFixture({ ...synthetic, rulesetVersion: 'v0' }, 'clean');
    assert.equal(verdict.committable, false);
    assert.ok(/re-review required/.test(verdict.issues.join(' ')));
  });
});

describe('record-time exclusions + synthetic placeholders (V-24/V-25)', () => {
  it('OWASP categories are detected without echoing the secret', () => {
    const findings = scanExcludedData('password=hunter2 sk-abcdefghijklmnopqrstuvwxyz0123456789');
    const categories = findings.map((f) => f.category);
    assert.ok(categories.includes('password'));
    assert.ok(categories.includes('access-token'));
    assert.ok(!JSON.stringify(findings).includes('hunter2'));
  });

  it('synthetic placeholders pass; real-shaped secrets fail the gate', () => {
    assert.equal(hasRealShapedSecret('auth: sk-REDACTED-0001'), false);
    assert.equal(hasRealShapedSecret('auth: sk-abcdefghijklmnopqrstuvwxyz0123456789'), true);
    const verdict = gateFixture(synthetic, 'leaked -----BEGIN PRIVATE KEY-----\nMIIxyz');
    assert.equal(verdict.committable, false);
  });

  it('stored-string + capture placeholders sanitise CR/LF, home, host, env', () => {
    assert.equal(sanitizeStoredString('a\r\nb\nc'), 'a b c');
    const out = applyCapturePlaceholders('/home/vincent/x on myhost TOKEN=abc123 session_id=deadbeefcafe', {
      home: '/home/vincent', hostname: 'myhost', envNames: ['TOKEN'],
    });
    assert.ok(!out.includes('/home/vincent'));
    assert.ok(out.includes('{{home}}') && out.includes('{{host}}'));
    assert.ok(out.includes('TOKEN={{env:TOKEN}}'));
    assert.ok(!out.includes('deadbeefcafe'));
  });
});

describe('planted-secret proof (V-26/B15)', () => {
  it('a planted synthetic-real-shaped secret trips a rule after allowlisting', () => {
    const scratch = `scratch fixture\napi_key=sk-${'Ab3d'.repeat(12)}`;
    assert.equal(plantedSecretTrips(scratch), true);
    const rules = matchScannerRules(scratch).map((m) => m.ruleId);
    assert.ok(rules.includes('verification-planted-canary'));
  });

  it('the placeholder itself is allowlisted and trips nothing', () => {
    assert.equal(plantedSecretTrips('auth: sk-REDACTED-0001'), false);
    const matches = matchScannerRules('auth: sk-REDACTED-0001');
    assert.ok(matches.every((m) => m.syntheticPlaceholder));
  });
});

describe('human sign-off gate (V-27)', () => {
  const recorded: FixtureManifest = {
    ...synthetic, provenance: 'recorded-sanitized', name: 'recorded-1',
  };

  it('recorded-sanitized without sign-off is not committable', () => {
    assert.equal(signOffState(recorded), 'missing');
    assert.equal(gateFixture(recorded, 'clean').committable, false);
  });

  it('sign-off makes a clean recorded fixture committable; synthetic needs none', () => {
    const signed = { ...recorded, signedOffBy: 'vincent', signedOffAt: RULESET_DATE };
    assert.equal(signOffState(signed), 'signed');
    assert.equal(gateFixture(signed, 'clean').committable, true);
    assert.equal(signOffState(synthetic), 'not-required');
  });

  it('per-field recorded provenance also requires sign-off', () => {
    const mixed: FixtureManifest = { ...synthetic, fields: { stdout: 'recorded-sanitized' } };
    assert.equal(signOffState(mixed), 'missing');
  });
});

describe('committed fixtures stay synthetic-only (E21 gate)', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const fixturesDir = join(here, 'fixtures');

  it('fault-replay fixture mirrors the TS scenario definitions', () => {
    const raw = readFileSync(join(fixturesDir, 'fault-replay-synthetic.json'), 'utf8');
    const parsed = JSON.parse(raw) as { scenarios: { id: string }[] };
    assert.deepEqual(
      parsed.scenarios.map((s) => s.id).sort(),
      SYNTHETIC_FAULT_SCENARIOS.map((s) => s.id).sort());
  });

  it('every committed fixture file passes its own gate and carries no secret', () => {
    for (const name of readdirSync(fixturesDir)) {
      const text = readFileSync(join(fixturesDir, name), 'utf8');
      assert.equal(hasRealShapedSecret(text), false, `${name} carries a real-shaped secret`);
      assert.ok(!text.includes('recorded-sanitized'), `${name} must not ship a recorded fixture pre-gate`);
    }
  });

  it('manifest template validates as a stamp shape', () => {
    const template = JSON.parse(
      readFileSync(join(fixturesDir, 'fixture-manifest.template.json'), 'utf8')) as FixtureManifest;
    const filled: FixtureManifest = {
      ...template, name: 'example', rulesetVersion: RULESET_VERSION,
      rulesetDate: RULESET_DATE, owner: RULESET_OWNER,
    };
    assert.deepEqual(validateManifest(filled), []);
  });
});
