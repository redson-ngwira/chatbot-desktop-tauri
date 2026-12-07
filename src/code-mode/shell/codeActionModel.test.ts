// F21 dispatch consumer mapping (pure half): binding action ids
// → CodeModeRoot/Timeline/ModeModelControls intents.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { codeActionIntent } from './codeActionModel.ts';

describe('codeActionIntent mapping', () => {
  it('pane.tab.N maps to zero-based pane indices 1..6 only', () => {
    assert.deepEqual(codeActionIntent('pane.tab.1'), { kind: 'pane-tab', index: 0 });
    assert.deepEqual(codeActionIntent('pane.tab.6'), { kind: 'pane-tab', index: 5 });
    assert.deepEqual(codeActionIntent('pane.tab.9'), { kind: 'unhandled' });
    assert.deepEqual(codeActionIntent('pane.tab.0'), { kind: 'unhandled' });
  });

  it('palette, quick-open, expand-all, mode/model cycle map to their seams', () => {
    assert.deepEqual(codeActionIntent('command-palette.open'), { kind: 'palette' });
    assert.deepEqual(codeActionIntent('quick-open.open'), { kind: 'quick-open' });
    assert.deepEqual(codeActionIntent('transcript.expand-all'), { kind: 'expand-all' });
    assert.deepEqual(codeActionIntent('composer.mode-cycle'), { kind: 'mode-cycle' });
    assert.deepEqual(codeActionIntent('model.cycle'), { kind: 'model-cycle' });
  });

  it('composer-owned actions are explicit no-ops (textarea owns them)', () => {
    assert.deepEqual(codeActionIntent('composer.steer'), { kind: 'composer-owned' });
    assert.deepEqual(codeActionIntent('composer.history-search'), { kind: 'composer-owned' });
  });

  it('unknown ids are unhandled, never guessed', () => {
    assert.deepEqual(codeActionIntent('bogus.action'), { kind: 'unhandled' });
    assert.deepEqual(codeActionIntent(''), { kind: 'unhandled' });
  });
});
