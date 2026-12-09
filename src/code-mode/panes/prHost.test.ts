// PR host glue: root resolution + context/open delegation over a
// fake invoke, plus the pure row/disabled-reason mapping.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PR_CONTEXT_NO_MATCH, PR_LIST_HOST_NOTE, filterPrRows, loadPullRequestContext,
  openPullRequestUrl, prContextRows, prDisabledText,
} from './prHost.ts';
import type { PullRequestContext } from './prHost.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resetWorkspaceRootForTest } from '../app/workspaceRoot.ts';

interface Call { command: string; args?: Record<string, unknown> }

const CTX: PullRequestContext = {
  branch: 'feature/x',
  headSha: 'abc1234567890def',
  upstream: 'origin/feature/x',
  remoteName: 'origin',
  remote: { host: 'github.com', owner: 'octo', repo: 'repo', kind: 'sshscp', original: 'git@github.com:octo/repo.git' },
  isGithub: true,
  baseBranch: 'main',
  canOpen: true,
  disabledReason: null,
};

function fakeInvoke(calls: Call[]): BridgeInvoke {
  resetWorkspaceRootForTest(); // fresh workspace store per test (shared singleton)
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    switch (command) {
      case 'agent_current_dir': return '/tmp/repo' as T;
      case 'code_pull_request_context': return CTX as T;
      case 'code_open_pull_request': return { url: 'https://github.com/octo/repo/pull/new/feature/x' } as T;
      default: throw new Error(`unexpected command ${command}`);
    }
  };
}

describe('prHost delegation', () => {
  it('loads context: cwd first, then code_pull_request_context with that root', async () => {
    const calls: Call[] = [];
    const { root, context } = await loadPullRequestContext(fakeInvoke(calls));
    assert.equal(root, '/tmp/repo');
    assert.deepEqual(context, CTX);
    assert.deepEqual(calls.map((c) => c.command), [
      'agent_current_dir', 'code_pull_request_context',
    ]);
    assert.deepEqual(calls[1]?.args, { root: '/tmp/repo' });
  });

  it('opens: cwd first, then code_open_pull_request, returning only the URL', async () => {
    const calls: Call[] = [];
    const url = await openPullRequestUrl(fakeInvoke(calls));
    assert.equal(url, 'https://github.com/octo/repo/pull/new/feature/x');
    assert.deepEqual(calls.map((c) => c.command), [
      'agent_current_dir', 'code_open_pull_request',
    ]);
    // versioning.ts forwards prNumber (undefined when omitted).
    const openArgs = calls[1]?.args ?? {};
    assert.equal(openArgs.root, '/tmp/repo');
    assert.equal(openArgs.prNumber, undefined);
  });

  it('propagates host rejections from load and open', async () => {
    resetWorkspaceRootForTest();
    const failing: BridgeInvoke = async <T>(command: string): Promise<T> => {
      if (command === 'agent_current_dir') return '/nope' as T;
      throw new Error('git status --branch failed');
    };
    const messageOf = async (run: () => Promise<unknown>): Promise<string> => {
      try {
        await run();
        return '';
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    };
    assert.equal(await messageOf(() => loadPullRequestContext(failing)), 'git status --branch failed');
    assert.equal(await messageOf(() => openPullRequestUrl(failing)), 'git status --branch failed');
  });
});

describe('prHost mapping', () => {
  it('states honestly that the host has no PR list', () => {
    assert.match(PR_LIST_HOST_NOTE, /not an agent pull-request list/i);
    assert.equal(/by this agent yet/i.test(PR_LIST_HOST_NOTE), false);
    assert.equal(PR_CONTEXT_NO_MATCH, 'No pull request context fields match your search.');
    assert.equal(/by this agent yet/i.test(PR_CONTEXT_NO_MATCH), false);
  });

  it('rows render only present fields, remote as host/owner/repo', () => {
    assert.deepEqual(prContextRows(CTX), [
      { label: 'Branch', value: 'feature/x' },
      { label: 'Base branch', value: 'main' },
      { label: 'Head', value: 'abc1234567890def' },
      { label: 'Upstream', value: 'origin/feature/x' },
      { label: 'Remote', value: 'github.com/octo/repo' },
    ]);
    const sparse: PullRequestContext = {
      ...CTX, branch: null, baseBranch: null, headSha: null, upstream: null, remote: null,
    };
    assert.deepEqual(prContextRows(sparse), [{ label: 'Remote', value: 'origin' }]);
  });

  it('disabled text maps every reason and is null when openable', () => {
    assert.equal(prDisabledText(CTX), null);
    const cases: Array<[PullRequestContext['disabledReason'], string]> = [
      ['detachedHead', 'Detached HEAD — no branch to open a pull request from.'],
      ['noRemote', 'No git remote configured.'],
      ['remoteNotGitHub', 'Remote is not on GitHub.'],
      ['missingHeadSha', 'No HEAD commit found.'],
    ];
    for (const [reason, text] of cases) {
      assert.equal(prDisabledText({ ...CTX, canOpen: false, disabledReason: reason }), text);
    }
    assert.equal(
      prDisabledText({ ...CTX, canOpen: false, disabledReason: null }),
      'A pull request cannot be opened from this checkout.',
    );
  });

  it('filter matches label/value case-insensitively; blank keeps all', () => {
    const rows = prContextRows(CTX);
    assert.deepEqual(filterPrRows(rows, ' '), rows);
    assert.deepEqual(filterPrRows(rows, 'FEATURE'), [
      { label: 'Branch', value: 'feature/x' },
      { label: 'Upstream', value: 'origin/feature/x' },
    ]);
    assert.deepEqual(filterPrRows(rows, 'upstream'), [
      { label: 'Upstream', value: 'origin/feature/x' },
    ]);
    assert.deepEqual(filterPrRows(rows, 'zzz'), []);
  });
});
