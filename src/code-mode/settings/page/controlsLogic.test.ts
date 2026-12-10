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
  it('keeps screenshot order without dead external entries', () => {
    // Cloud Agents / Docs omitted: no such surface or destination
    // exists in this build, so the rows must not render as dead buttons.
    assert.deepEqual(
      SETTINGS_NAV.map((item) => item.label),
      [
        'General', 'Appearance', 'Plan & Usage', 'Agents',
        'Models', 'Voice', 'Source Control', 'Browser & Network',
        'Code Intelligence', 'Beta',
      ],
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
