import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SETTINGS_NAV, filterSettingsNav, stepValue,
} from './controlsLogic.ts';

describe('stepValue', () => {
  it('steps and clamps to bounds', () => {
    assert.equal(stepValue(100, -1, 50, 200, 10), 90);
    assert.equal(stepValue(50, -1, 50, 200, 10), 50);
    assert.equal(stepValue(200, 1, 50, 200, 10), 200);
    assert.equal(stepValue(198, 1, 50, 200, 10), 200);
  });

  it('defaults to a step of 1', () => {
    assert.equal(stepValue(12, 1, 8, 28), 13);
  });
});

describe('settings nav', () => {
  it('keeps screenshot order with Docs/Cloud Agents external', () => {
    assert.deepEqual(
      SETTINGS_NAV.map((item) => item.label),
      [
        'General', 'Appearance', 'Plan & Usage', 'Agents', 'Cloud Agents',
        'Models', 'Voice', 'Source Control', 'Browser & Network',
        'Code Intelligence', 'Beta', 'Docs',
      ],
    );
    assert.deepEqual(
      SETTINGS_NAV.filter((i) => i.external).map((i) => i.id),
      ['cloud-agents', 'docs'],
    );
  });

  it('filters case-insensitively and trims', () => {
    assert.deepEqual(
      filterSettingsNav('  BROWSER ').map((i) => i.id),
      ['browser-network'],
    );
    assert.equal(filterSettingsNav('').length, SETTINGS_NAV.length);
    assert.deepEqual(filterSettingsNav('zzz'), []);
  });
});
