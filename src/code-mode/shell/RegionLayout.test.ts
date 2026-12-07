// Hand-authored oracles for the F5 concession solver (S-01..S-05, S-14,
// S-20, S-21) and the pure shell keyboard math consumed by RegionDivider
// (S-03) and SurfaceHost's tab strip (K6). Width-matrix expectations are
// computed by hand from the spec constants: stored 460, floor 320, icon
// rail 56, expanded rail 248, conversation minimum 320, dividers 8+8.
// DOM/React behaviour (mounted-hidden identity, focus) is tsc/build and
// fixture-verified only — node:test does not render JSX. The V1/B1
// visual recheck against real panes is owned post-F11 (F11-T5/V-27).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dragWidthAt, isContextSectionVisible, parseEphemeralLayoutRecord,
  percentForWidth, resolvePreferredWidth, resolveRailMode, rovingTabIndex,
  solveConcession, widthAfterDividerKey, widthForPercent,
  CONVERSATION_MIN_WIDTH, DIVIDER_WIDTH, EXPANDED_RAIL_WIDTH, ICON_RAIL_WIDTH,
  INSPECTOR_FLOOR_WIDTH,
} from './RegionLayout.ts';

const at = (viewportWidth: number, overrides: object = {}) => solveConcession({
  viewportWidth, storedWidth: 460, inspectorOpen: true, tasksOpen: true, ...overrides,
});

describe('spec constants (V1 matrix pins)', () => {
  it('pins floor / icon rail / expanded rail / conversation minimum / divider', () => {
    assert.equal(INSPECTOR_FLOOR_WIDTH, 320);
    assert.equal(ICON_RAIL_WIDTH, 56);
    assert.equal(EXPANDED_RAIL_WIDTH, 248);
    assert.equal(CONVERSATION_MIN_WIDTH, 320);
    assert.equal(DIVIDER_WIDTH, 8);
  });
});

describe('S-01 concession matrix at stored 460 (V1 rows)', () => {
  it('1600px: preferred fit, inspector at stored 460, centre absorbs', () => {
    const d = at(1600);
    assert.equal(d.stage, 'preferred');
    assert.equal(d.railMode, 'expanded');
    assert.equal(d.inspectorWidth, 460);
    assert.equal(d.conversationWidth, 1600 - 248 - 8 - 8 - 460);
    assert.equal(d.inspectorPercent, 28.75);
  });

  it('1280px: preferred fit at stored 460 (no stretching)', () => {
    const d = at(1280);
    assert.equal(d.stage, 'preferred');
    assert.equal(d.inspectorWidth, 460);
    assert.equal(d.conversationWidth, 1280 - 248 - 16 - 460);
  });

  it('1024px: expanded boundary, inspector shrinks toward the floor', () => {
    const d = at(1024);
    assert.equal(d.railMode, 'expanded');
    assert.equal(d.stage, 'shrunk');
    // 1024 - 248 - 8 - 8 - 320 (conversation min) = 440, still >= floor.
    assert.equal(d.inspectorWidth, 440);
    assert.equal(d.conversationWidth, 320);
  });

  it('768px: icon rail, inspector shrinks but both minima still fit', () => {
    const d = at(768);
    assert.equal(d.railMode, 'icon');
    assert.equal(d.railWidth, 56);
    assert.equal(d.stage, 'shrunk');
    // 768 - 56 - 16 - 320 = 376.
    assert.equal(d.inspectorWidth, 376);
    assert.equal(d.conversationWidth, 320);
  });

  it('360px: below the floor, derived-closed with preference untouched', () => {
    const d = at(360);
    assert.equal(d.railMode, 'icon');
    assert.equal(d.stage, 'derived-closed');
    assert.equal(d.inspectorOpen, false);
    assert.equal(d.derivedClosed, true);
    assert.equal(d.closeReason, 'concession');
    assert.equal(d.inspectorWidth, 0);
    assert.equal(d.inspectorPercent, null);
    assert.equal(d.preferredWidth, 460); // stored preference reported intact
    assert.equal(d.conversationWidth, 360 - 56 - 8); // centre absorbs last
    assert.equal(d.oneViewEligible, true);
  });

  it('tiny viewport: centre absorbs last, widths never negative', () => {
    const d = at(40);
    assert.equal(d.inspectorWidth, 0);
    assert.equal(d.conversationWidth, 0);
  });

  it('derived-closed is not stored-closed: widening auto-restores (B2)', () => {
    const stored = Object.freeze({ width: 460, inspector: true, tasks: true });
    const narrow = solveConcession({
      viewportWidth: 360, storedWidth: stored.width, inspectorOpen: stored.inspector,
    });
    assert.equal(narrow.derivedClosed, true);
    const wide = solveConcession({
      viewportWidth: 1280, storedWidth: stored.width, inspectorOpen: stored.inspector,
    });
    assert.equal(wide.inspectorOpen, true);
    assert.equal(wide.inspectorWidth, 460); // restored without any click
    assert.deepEqual({ ...stored }, { width: 460, inspector: true, tasks: true });
  });

  it('never stretches beyond the stored preference', () => {
    assert.equal(at(2400).inspectorWidth, 460);
    assert.equal(at(2400, { storedWidth: 320 }).inspectorWidth, 320);
  });

  it('stored width is clamped to the F3a 320-760 range', () => {
    assert.equal(at(1600, { storedWidth: 1000 }).preferredWidth, 760);
    assert.equal(at(1600, { storedWidth: 1000 }).inspectorWidth, 760);
    assert.equal(at(1600, { storedWidth: 12 }).preferredWidth, 320);
  });
});

describe('stored-closed vs task-switch derivation (S-21)', () => {
  it('stored-closed keeps reason/stage distinct from concession', () => {
    const d = at(1600, { inspectorOpen: false });
    assert.equal(d.stage, 'stored-closed');
    assert.equal(d.closeReason, 'stored-closed');
    assert.equal(d.derivedClosed, false);
    assert.equal(d.conversationWidth, 1600 - 248 - 8);
  });

  it('task switch derives closed at any width, preference intact', () => {
    const d = at(1600, { inspectorForceClosed: true });
    assert.equal(d.stage, 'task-switch-closed');
    assert.equal(d.closeReason, 'task-switch');
    assert.equal(d.derivedClosed, true);
    assert.equal(d.preferredWidth, 460);
    assert.equal(d.oneViewEligible, true);
    // Clearing the derivation (new task settled / user reopens) restores.
    assert.equal(at(1600).inspectorWidth, 460);
  });

  it('stored-closed wins over the task-switch derivation', () => {
    const d = at(1600, { inspectorOpen: false, inspectorForceClosed: true });
    assert.equal(d.closeReason, 'stored-closed');
    assert.equal(d.derivedClosed, false);
  });
});

describe('S-14 rail modes', () => {
  it('auto: expanded at >=1024, icon below, hidden when tasks pref off', () => {
    assert.equal(resolveRailMode(true, 1024), 'expanded');
    assert.equal(resolveRailMode(true, 1023), 'icon');
    assert.equal(resolveRailMode(false, 1600), 'hidden');
    assert.equal(at(1600, { tasksOpen: false }).railWidth, 0);
    assert.equal(at(1600, { tasksOpen: false }).conversationWidth, 1600 - 8 - 460);
  });

  it('manual override re-expands below the boundary and concedes inspector', () => {
    const d = at(768, { railModePreference: 'expanded' });
    assert.equal(d.railMode, 'expanded');
    // 768 - 248 - 16 - 320 = 184 < 320 floor: derived-closed.
    assert.equal(d.derivedClosed, true);
    assert.equal(resolveRailMode(true, 1600, 'icon'), 'icon');
  });

  it('unmeasured viewport renders the preference without conflating stages', () => {
    const d = at(0);
    assert.equal(d.measured, false);
    assert.equal(d.stage, 'unmeasured');
    assert.equal(d.inspectorWidth, 460);
    assert.equal(d.railMode, 'expanded');
    assert.equal(at(-50).measured, false);
    assert.equal(at(Number.NaN).measured, false);
  });
});

describe('S-02 ephemeral percent record (back-compatible, never stored)', () => {
  it('parses current and legacy field names tolerantly', () => {
    assert.deepEqual(
      parseEphemeralLayoutRecord({ percent: 42.5, viewportWidth: 1000 }),
      { percent: 42.5, viewportWidth: 1000 },
    );
    assert.deepEqual(
      parseEphemeralLayoutRecord({ widthPercent: 25, pxViewportWidth: 800 }),
      { percent: 25, viewportWidth: 800 },
    );
    assert.deepEqual(parseEphemeralLayoutRecord({ percent: 'x', viewportWidth: -1 }),
      { percent: null, viewportWidth: null });
    assert.deepEqual(parseEphemeralLayoutRecord(null), { percent: null, viewportWidth: null });
    assert.equal(parseEphemeralLayoutRecord({ percent: 240 }).percent, 100); // clamped
  });

  it('percent <-> width round-trips at a viewport', () => {
    assert.equal(percentForWidth(460, 920), 50);
    assert.equal(widthForPercent(50, 920), 460);
    assert.equal(percentForWidth(460, 0), null);
    assert.equal(widthForPercent(50, 0), 0);
  });

  it('exact px restores only at the saved viewport; percent elsewhere', () => {
    const record = { percent: 28.75, viewportWidth: 1600 };
    assert.equal(resolvePreferredWidth(460, record, 1600), 460); // exact px
    // At 1280: 28.75% = 368 clamped into 320-760 as the new preference.
    assert.equal(resolvePreferredWidth(460, record, 1280), 368);
    assert.equal(resolvePreferredWidth(460, { percent: null, viewportWidth: null }, 1280), 460);
    assert.equal(resolvePreferredWidth(460, record, 0), 460); // unmeasured
  });
});

describe('S-03/S-20 divider math', () => {
  it('arrows move the divider (Left widens, Right narrows), Shift is coarse', () => {
    assert.equal(widthAfterDividerKey(460, 'ArrowLeft', false), 476);
    assert.equal(widthAfterDividerKey(460, 'ArrowRight', false), 444);
    assert.equal(widthAfterDividerKey(460, 'ArrowLeft', true), 524);
    assert.equal(widthAfterDividerKey(460, 'ArrowRight', true), 396);
  });

  it('Home/End jump to the stored bounds; clamps at both ends', () => {
    assert.equal(widthAfterDividerKey(460, 'Home', false), 320);
    assert.equal(widthAfterDividerKey(460, 'End', false), 760);
    assert.equal(widthAfterDividerKey(320, 'ArrowRight', true), 320);
    assert.equal(widthAfterDividerKey(760, 'ArrowLeft', true), 760);
    assert.equal(widthAfterDividerKey(460, 'PageDown', false), null);
    assert.equal(widthAfterDividerKey(460, 'x', false), null);
  });

  it('drag width is frozen-start geometry: moves never compound (S-20)', () => {
    // Divider dragged right narrows the right-hand inspector.
    assert.equal(dragWidthAt(460, 100, 260), 320); // 460-160 clamped at floor
    assert.equal(dragWidthAt(460, 100, 100), 460);
    assert.equal(dragWidthAt(460, 100, 40), 520);
    // Recomputing from the same frozen start at a later point is a pure
    // function of that point — not the previous drag result plus delta.
    assert.equal(dragWidthAt(460, 100, 60), 500);
    assert.equal(dragWidthAt(460, 100, 1000), 320); // clamped at floor
    assert.equal(dragWidthAt(460, 100, -1000), 760); // clamped at max
  });
});

describe('K6 roving-tabindex math (SurfaceHost strip)', () => {
  it('arrows wrap, Home/End jump, unknown keys hold position', () => {
    assert.equal(rovingTabIndex(0, 'ArrowRight', 3), 1);
    assert.equal(rovingTabIndex(2, 'ArrowRight', 3), 0);
    assert.equal(rovingTabIndex(0, 'ArrowLeft', 3), 2);
    assert.equal(rovingTabIndex(1, 'ArrowDown', 3), 2);
    assert.equal(rovingTabIndex(1, 'ArrowUp', 3), 0);
    assert.equal(rovingTabIndex(2, 'Home', 3), 0);
    assert.equal(rovingTabIndex(0, 'End', 3), 2);
    assert.equal(rovingTabIndex(1, 'Tab', 3), 1);
    assert.equal(rovingTabIndex(0, 'ArrowRight', 0), -1);
  });
});

describe('S-23 Context-section gate (slot contract)', () => {
  it('visible only in an openly rendered inspector at/above the floor', () => {
    assert.equal(isContextSectionVisible(
      { inspectorOpen: true, derivedClosed: false, inspectorWidth: 460 }), true);
    assert.equal(isContextSectionVisible(
      { inspectorOpen: true, derivedClosed: false, inspectorWidth: 320 }), true);
    assert.equal(isContextSectionVisible(
      { inspectorOpen: true, derivedClosed: false, inspectorWidth: 319 }), false);
    assert.equal(isContextSectionVisible(
      { inspectorOpen: false, derivedClosed: true, inspectorWidth: 0 }), false);
    assert.equal(isContextSectionVisible(at(1600)), true);
    assert.equal(isContextSectionVisible(at(360)), false);
  });
});
