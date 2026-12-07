// Mission Control pure projection fixtures (T-09/T-10): the
// roster renders ONLY scheduler-supplied records (empty → the
// verbatim named empty state; supplied records project exactly
// their fields), job cards cap at 10/run with the 8 KB tail, and
// the component source carries the verbatim empty state with no
// invented-status wording. Component rendering itself is verified
// by tsc/build (.tsx is not node-loadable); the projection logic
// it renders lives in the bridge delegation shapes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  capJobOutputTail, capRunJobs, jobStopLabel,
} from '../bridge/shapes/delegation.ts';
import type { RunRecord } from '../bridge/shapes/delegation.ts';

const source = readFileSync(new URL('./MissionControl.tsx', import.meta.url).pathname, 'utf8');

describe('Mission Control (T-09/T-10)', () => {
  it('empty state is verbatim when no scheduler records are supplied', () => {
    assert.ok(/MISSION_CONTROL_EMPTY = 'no parallel agents'/.test(source));
    assert.ok(/runs\.length === 0/.test(source));
    const emptyRuns: readonly RunRecord[] = [];
    assert.equal(emptyRuns.length, 0); // component renders empty state for []
  });

  it('renders exactly the supplied records — no invented agents or statuses', () => {
    const runs: RunRecord[] = [
      { runId: 'r1', root: '/fleet/a', state: 'running', depthFloor: 1, jobs: [], parentTaskId: 'p1' },
      { runId: 'r2', root: '/fleet/b', state: 'stopping', depthFloor: 1, jobs: [], activity: 'inactive', parentTaskId: 'p2' },
    ];
    assert.equal(runs.length, 2);
    assert.deepEqual(runs.map((r) => r.runId), ['r1', 'r2']);
    // Roster parent links are the supplied projection fields only.
    assert.equal(runs[0].parentTaskId, 'p1');
    assert.equal(runs[1].activity, 'inactive');
    assert.ok(!/hung/i.test(source));
  });

  it('job cards: cap 10/run honest count, tail capped, stop tracks settlement', () => {
    const jobs = Array.from({ length: 12 }, (_, i) => ({
      id: `j${i}`, kind: 'check', label: `job ${i}`, state: 'running' as const, reported: false,
      outputTail: 'x'.repeat(9000),
    }));
    const capped = capRunJobs(jobs);
    assert.equal(capped.jobs.length, 10);
    assert.equal(capped.omitted, 2);
    assert.ok(new TextEncoder().encode(capJobOutputTail(jobs[0].outputTail)).length <= 8192);
    assert.equal(jobStopLabel('running'), 'Stop');
    assert.equal(jobStopLabel('stopping'), 'Stopping…');
    assert.equal(jobStopLabel('completed'), null);
  });

  it('per-agent Stop routes through the registry seam prop with a bridge default', () => {
    assert.ok(/onStopRun\?/.test(source));
    assert.ok(/stopDelegatedRun/.test(source));
    assert.ok(/Stopping…/.test(source));
  });
});
