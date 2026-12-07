// ConversationScroll fixtures (C-24): FOLLOW_THRESHOLD_PX = 48,
// reader-attributed follow, jump-to-latest, prepend anchors.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FOLLOW_THRESHOLD_PX, anchorIdForTurn, bottomScrollTop,
  initialScrollFollow, isProgrammaticScroll, isWithinFollowThreshold,
  reduceScrollFollow, scrollTopAfterPrepend, showsJumpChip,
  type ScrollMetrics,
} from './ConversationScroll.ts';

const at = (distance: number): ScrollMetrics => ({
  scrollTop: 1000 - distance, scrollHeight: 2000, clientHeight: 1000,
});

describe('follow threshold (C-24)', () => {
  it('the adopted constant is 48px', () => {
    assert.equal(FOLLOW_THRESHOLD_PX, 48);
  });

  it('distance 48 follows; 49 unfollows', () => {
    assert.equal(isWithinFollowThreshold(at(48)), true);
    assert.equal(isWithinFollowThreshold(at(49)), false);
    assert.equal(isWithinFollowThreshold(at(0)), true);
  });
});

describe('reader attribution', () => {
  it('programmatic writes never unfollow', () => {
    const s0 = initialScrollFollow(true);
    const r = reduceScrollFollow(s0, { type: 'programmatic-scroll', metrics: at(900) });
    assert.equal(r.state.following, true);
    assert.equal(r.pinToBottom, false);
  });

  it('a reader deviation unfollows and content stops pinning', () => {
    const r = reduceScrollFollow(initialScrollFollow(true), {
      type: 'reader-scroll', metrics: at(400),
    });
    assert.equal(r.state.following, false);
    const appended = reduceScrollFollow(r.state, { type: 'content-appended' });
    assert.equal(appended.pinToBottom, false);
  });

  it('scrolling back to the bottom re-follows', () => {
    const unfollowed = reduceScrollFollow(initialScrollFollow(true), {
      type: 'reader-scroll', metrics: at(400),
    }).state;
    const back = reduceScrollFollow(unfollowed, {
      type: 'reader-scroll', metrics: at(10),
    });
    assert.equal(back.state.following, true);
    assert.equal(reduceScrollFollow(back.state, { type: 'content-appended' }).pinToBottom, true);
  });

  it('expected programmatic tops are recognised', () => {
    assert.equal(isProgrammaticScroll(at(0), 1000), true);
    assert.equal(isProgrammaticScroll(at(300), 1000), false);
    assert.equal(isProgrammaticScroll(at(0), null), false);
  });
});

describe('jump-to-latest chip (C-24)', () => {
  it('shows only while unfollowed during streaming', () => {
    const unfollowed = reduceScrollFollow(initialScrollFollow(true), {
      type: 'reader-scroll', metrics: at(400),
    }).state;
    assert.equal(showsJumpChip(unfollowed), true);
    assert.equal(showsJumpChip({ ...unfollowed, streaming: false }), false);
    assert.equal(showsJumpChip({ ...unfollowed, following: true }), false);
  });

  it('jump-to-latest re-follows and pins', () => {
    const unfollowed = reduceScrollFollow(initialScrollFollow(true), {
      type: 'reader-scroll', metrics: at(400),
    }).state;
    const r = reduceScrollFollow(unfollowed, { type: 'jump-to-latest', targetTop: 1000 });
    assert.equal(r.state.following, true);
    assert.equal(r.pinToBottom, true);
    assert.equal(r.state.expectedProgrammaticTop, 1000);
  });

  it('reader TOC jumps unfollow', () => {
    const r = reduceScrollFollow(initialScrollFollow(true), {
      type: 'reader-jump', targetTop: 120,
    });
    assert.equal(r.state.following, false);
  });
});

describe('prepend anchors + bottom', () => {
  it('scrollTop shifts by the added height', () => {
    assert.equal(scrollTopAfterPrepend(200, 350), 550);
    assert.equal(scrollTopAfterPrepend(200, -50), 200);
    const r = reduceScrollFollow(initialScrollFollow(), {
      type: 'prepend', addedHeight: 350, scrollTop: 200,
    });
    assert.equal(r.adjustedScrollTop, 550);
  });

  it('bottom and anchor ids', () => {
    assert.equal(bottomScrollTop({ scrollTop: 0, scrollHeight: 2000, clientHeight: 1000 }), 1000);
    assert.equal(anchorIdForTurn(7), 'cm-conv-turn-7');
  });
});
