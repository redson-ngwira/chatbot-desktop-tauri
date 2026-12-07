// B-U3 shape fixtures: closed enum (no JS/hosted verbs),
// per-origin approval key, A-10 screenshot caps, fixed agent-PTY
// size, E2 estimator mirror.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BROWSER_ACTION_KINDS,
  MAX_SCREENSHOT_BYTES,
  estimateTokens,
  hostApprovalKeyOf,
  isFixedAgentPtySize,
  measurePage,
  parseBrowserActionKind,
  screenshotCapViolations,
  type ScreenshotRef,
} from './actuation.ts';

describe('closed browser action enum', () => {
  it('has exactly the eleven RP-U10 verbs and rejects JS/hosted spellings', () => {
    assert.equal(BROWSER_ACTION_KINDS.length, 11);
    for (const ok of ['navigate', 'click', 'type', 'snapshot', 'screenshot', 'tabs']) {
      assert.equal(parseBrowserActionKind({ kind: ok }), ok);
    }
    for (const banned of ['evaluate', 'run_code', 'run-code', 'hosted', 'eval', 'script']) {
      assert.equal(parseBrowserActionKind({ kind: banned, code: 'x' }), null, banned);
    }
    assert.equal(parseBrowserActionKind({}), null);
    assert.equal(parseBrowserActionKind('navigate'), null);
  });
});

describe('per-host approval key (RP-H8b)', () => {
  it('keys environment/protocol/host/port and refuses credentialed URLs', () => {
    assert.deepEqual(hostApprovalKeyOf('http://LOCALHOST:5173/app', 'code'), {
      environment: 'code', protocol: 'http', host: 'localhost', port: 5173,
    });
    assert.deepEqual(hostApprovalKeyOf('https://example.com/x', 'code'), {
      environment: 'code', protocol: 'https', host: 'example.com', port: 443,
    });
    assert.equal(hostApprovalKeyOf('https://user:pw@example.com/', 'code'), null);
    assert.equal(hostApprovalKeyOf('data:text/html,hi', 'code'), null);
    assert.equal(hostApprovalKeyOf('not a url', 'code'), null);
  });
});

describe('screenshot caps (A-10)', () => {
  const base: ScreenshotRef = {
    path: '.redchats/code/evidence/t/1-abc.png', width: 800, height: 600,
    costClass: 'unknown', sizeBytes: 1024, taskId: 't',
  };
  it('accepts within caps and refuses oversize by name', () => {
    assert.deepEqual(screenshotCapViolations(base), []);
    assert.deepEqual(
      screenshotCapViolations({ ...base, sizeBytes: MAX_SCREENSHOT_BYTES + 1 }),
      ['screenshot-bytes-5mib'],
    );
    assert.deepEqual(
      screenshotCapViolations({ ...base, width: 4000 }),
      ['screenshot-long-edge-2560px'],
    );
  });
});

describe('agent PTY + E2 mirror', () => {
  it('fixed 120x40 only; estimator is ceil(utf8bytes/4)', () => {
    assert.equal(isFixedAgentPtySize({ cols: 120, rows: 40 }), true);
    assert.equal(isFixedAgentPtySize({ cols: 80, rows: 24 }), false);
    assert.equal(estimateTokens(''), 0);
    assert.equal(estimateTokens('abcd'), 1);
    assert.equal(estimateTokens('abcde'), 2);
    assert.deepEqual(measurePage('x'.repeat(40), 12, 30_000), {
      bytes: 40, estimatedTokens: 10, actionsPerMinute: 24,
    });
    assert.equal(measurePage('x', 5, 0).actionsPerMinute, 0);
  });
});
