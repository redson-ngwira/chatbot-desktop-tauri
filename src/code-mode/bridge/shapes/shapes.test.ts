import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type DocumentContent,
  type FileEntry,
  type ProjectContext,
  type SearchPayload,
} from './project.ts';
import {
  type ChangesPayload,
  type ReconcileVerdict,
  type StageResult,
} from './proposal.ts';
import type {
  ExecutionCapabilities,
  PrepareResult,
  ToolResult,
} from './run.ts';
import type {
  GitSummary,
  PullRequestContext,
  WorktreeInfo,
} from './versioning.ts';
import type { InspectReport, PreviewAction } from './preview.ts';

function keys(value: object): string[] {
  return Object.keys(value).sort();
}

describe('project/search DTO drift fixtures (protocol.rs)', () => {
  it('DocumentContent carries nulls for missing/binary/oversized states', () => {
    const missing: DocumentContent = {
      path: 'nope.txt', text: null, sizeBytes: null,
      binary: false, oversized: false, missing: true,
    };
    assert.deepEqual(keys(missing), [
      'binary', 'missing', 'oversized', 'path', 'sizeBytes', 'text',
    ]);
    const binary: DocumentContent = { ...missing, binary: true, missing: false };
    assert.equal(binary.text, null);
  });

  it('FileEntry omits sizeBytes for directories (skip-serialised)', () => {
    const dir: FileEntry = { path: 'src', kind: 'directory' };
    assert.deepEqual(keys(dir), ['kind', 'path']);
    const file: FileEntry = { path: 'src/a.ts', kind: 'file', sizeBytes: 42 };
    assert.deepEqual(keys(file), ['kind', 'path', 'sizeBytes']);
  });

  it('search payload carries proposed/omittedCount/limitReasons (B-F6)', () => {
    const payload: SearchPayload = {
      generation: 7,
      matches: [
        { path: 'src/a.ts', line: 1, column: 2, excerpt: 'needle', proposed: false },
        { path: 'src/b.ts', line: 3, column: 1, excerpt: 'needle', proposed: true },
      ],
      omittedCount: 5,
      totalMatches: 12,
      limited: true,
      limitReasons: ['entry-cap', 'timeout'],
      partialFiles: ['src/big.ts'],
    };
    assert.deepEqual(keys(payload), [
      'generation', 'limitReasons', 'limited', 'matches',
      'omittedCount', 'partialFiles', 'totalMatches',
    ]);
    assert.deepEqual(keys(payload.matches[0] as object), [
      'column', 'excerpt', 'line', 'path', 'proposed',
    ]);
    // Overlay-off invariant (B-F6): zero proposed when overlay is off.
    const off: SearchPayload = {
      ...payload,
      matches: payload.matches.map((m) => ({ ...m, proposed: false })),
    };
    assert.ok(off.matches.every((m) => !m.proposed));
    const ctx: ProjectContext = {
      sources: [{ path: '/p/AGENTS.md', text: 'framed', truncated: true }],
      notices: ['dropped /q/AGENTS.md: instruction file limit (8 files)'],
    };
    assert.deepEqual(keys(ctx), ['notices', 'sources']);
  });
});

describe('proposal DTO drift fixtures (protocol.rs)', () => {
  it('ChangesPayload is {changes, records, verdicts} with ReconcileVerdict', () => {
    const payload: ChangesPayload = {
      changes: [{ path: 'a.txt', before: 'old', after: null }],
      records: [{
        id: 'e1', path: 'a.txt', kind: 'edit', phase: 'applied',
        revision: 2, before: 'old', after: 'new',
      }],
      verdicts: [{ scope: 'digest', editId: 'e1', verdict: 'applied' }],
    };
    assert.deepEqual(keys(payload), ['changes', 'records', 'verdicts']);
    assert.deepEqual(keys(payload.verdicts[0] as object), ['editId', 'scope', 'verdict']);
    const kinds: ReconcileVerdict['verdict'][] = [
      'not-started', 'applied', 'conflict', 'unknown',
    ];
    assert.equal(kinds.length, 4);
    const stage: StageResult = { outcome: 'created', id: 'e2', path: 'b.txt', revision: 1 };
    assert.deepEqual(keys(stage), ['id', 'outcome', 'path', 'revision']);
    const dropped: StageResult = { outcome: 'dropped', id: null, path: 'b.txt', revision: null };
    assert.equal(dropped.id, null);
  });
});

describe('versioning DTO drift fixtures (protocol.rs + crates)', () => {
  it('GitSummary carries the full counts and nullable totals', () => {
    const summary: GitSummary = {
      isRepo: true, branch: 'main', upstream: 'origin/main', ahead: 1, behind: null,
      detached: false,
      changes: [{
        path: 'a.ts', origPath: null, index: 'M', worktree: ' ',
        kind: 'modified', added: 3, deleted: 1,
      }],
      stagedCount: 1, unstagedCount: 0, untrackedCount: 2, conflictedCount: 0,
      binaryCount: 0, addedLines: 3, deletedLines: 1,
    };
    assert.deepEqual(keys(summary), [
      'addedLines', 'ahead', 'behind', 'binaryCount', 'branch', 'changes',
      'conflictedCount', 'deletedLines', 'detached', 'isRepo', 'stagedCount',
      'unstagedCount', 'untrackedCount', 'upstream',
    ]);
  });

  it('PullRequestContext and WorktreeInfo keep nullable pins', () => {
    const pr: PullRequestContext = {
      branch: 'feature/x', headSha: 'a'.repeat(40), upstream: 'origin/main',
      remoteName: 'origin',
      remote: { host: 'github.com', owner: 'octo', repo: 'repo', kind: 'sshscp', original: 'git@github.com:octo/repo.git' },
      isGithub: true, baseBranch: 'main', canOpen: true, disabledReason: null,
    };
    assert.deepEqual(keys(pr), [
      'baseBranch', 'branch', 'canOpen', 'disabledReason', 'headSha',
      'isGithub', 'remote', 'remoteName', 'upstream',
    ]);
    const wt: WorktreeInfo = {
      path: '/wt', headSha: null, branch: null, detached: true,
      bare: false, locked: null, prunable: 'gitdir file points to non-existent location',
    };
    assert.equal(wt.prunable?.startsWith('gitdir'), true);
  });
});

describe('run DTO drift fixtures (B-F6 enforcement triple)', () => {
  it('prepare/tool results carry ticket, trace, and grant key shapes', () => {
    const prepared: PrepareResult = {
      ticketId: 't1', callId: 'c1', tool: 'stage_document', kind: 'edit',
      requirement: 'needsApproval', needsApproval: true,
      grantKey: { type: 'edit-file', path: 'src/a.ts' },
    };
    assert.deepEqual(keys(prepared), [
      'callId', 'grantKey', 'kind', 'needsApproval', 'requirement', 'ticketId', 'tool',
    ]);
    const checkKey: PrepareResult = {
      ...prepared, tool: 'run_project_command', kind: 'check',
      grantKey: { type: 'check-program', program: '/usr/bin/cargo', argsPrefix: ['test'] },
    };
    assert.equal(checkKey.grantKey?.type, 'check-program');
    const result: ToolResult = {
      callId: 'c1', tool: 'stage_document', ok: false, error: 'Declined by user.',
      trace: { ticketId: 't1', kind: 'edit', requirement: 'needsApproval', outcome: 'declined' },
    };
    assert.deepEqual(keys(result), ['callId', 'error', 'ok', 'tool', 'trace']);
    assert.ok(!('output' in result));
  });

  it('enforcement fixtures per branch: probed / unprobed / non-linux / no-tools', () => {
    const linuxProbed: ExecutionCapabilities = {
      enforcement: 'full', backend: 'bwrap', reason: 'bwrap functional probe passed',
      checkPrograms: ['cargo'], writableChecks: true, tools: ['stage_document'],
    };
    const linuxUnprobed: ExecutionCapabilities = {
      enforcement: 'unavailable', backend: 'bwrap',
      reason: 'bwrap functional probe did not pass; no checks run',
      checkPrograms: [], writableChecks: false, tools: ['stage_document'],
    };
    const nonLinux: ExecutionCapabilities = {
      enforcement: 'unavailable', backend: 'seatbelt',
      reason: 'Seatbelt unverified (B-MAC); unavailable-by-policy',
      checkPrograms: [], writableChecks: false, tools: [],
    };
    // "Available but no tools" is distinct from "unavailable" (B-F6).
    const noTools: ExecutionCapabilities = { ...linuxProbed, checkPrograms: [], tools: [] };
    for (const caps of [linuxProbed, linuxUnprobed, nonLinux, noTools]) {
      assert.deepEqual(keys(caps), [
        'backend', 'checkPrograms', 'enforcement', 'reason', 'tools', 'writableChecks',
      ]);
    }
    assert.equal(noTools.enforcement, 'full');
    assert.equal(nonLinux.enforcement, 'unavailable');
    assert.notEqual(noTools.enforcement, nonLinux.enforcement);
  });
});

describe('preview DTO drift fixtures (RP-F8)', () => {
  it('InspectReport flattens validated page fields plus host size', () => {
    const report: InspectReport = {
      origin: 'http://localhost:3000', path: '/',
      width: 800, height: 600, documentWidth: 800, documentHeight: 600,
      dpr: 2, domReadyMs: 10, loadMs: 20, scanCount: 42, overflowTotal: 1,
      overflow: [{ tag: 'div', left: 0, right: 900, width: 900 }],
      consoleEntries: [{ level: 'error', message: 'boom' }],
      consoleTotal: 1, consoleDropped: 0,
      hostWidth: 800, hostHeight: 600, sizeMismatch: false,
    };
    assert.deepEqual(keys(report), [
      'consoleDropped', 'consoleEntries', 'consoleTotal', 'documentHeight',
      'documentWidth', 'domReadyMs', 'dpr', 'height', 'hostHeight', 'hostWidth',
      'loadMs', 'origin', 'overflow', 'overflowTotal', 'path', 'scanCount',
      'sizeMismatch', 'width',
    ]);
    assert.equal(report.hostWidth, 800);
    const actions: PreviewAction[] = [
      { kind: 'navigate', address: 'localhost:3000' }, { kind: 'back' },
      { kind: 'forward' }, { kind: 'reload' }, { kind: 'focus' },
      { kind: 'viewport', width: 390, height: 844 },
    ];
    assert.equal(actions.length, 6);
  });
});
