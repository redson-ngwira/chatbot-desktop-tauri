// Delegation shape projections (B-U2/T-09/T-10): job-card anatomy
// over scheduler-supplied records — cap 10/run with honest omitted
// count, Stop labels tracking settlement states, reported-once
// unread marker, 8 KB tail cap on multibyte text, roster path
// supply from supplied fields only.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  capJobOutputTail, capRunJobs, jobIsUnread, jobStopLabel, runActivityOf, runDisplayPath,
  JOB_OUTPUT_TAIL_CAP_BYTES, JOB_RECORDS_PER_RUN_CAP,
  type JobRecord, type RunRecord,
} from './delegation.ts';

function job(overrides: Partial<JobRecord> = {}): JobRecord {
  return { id: 'j1', kind: 'check', label: 'tests', state: 'running', reported: false, ...overrides };
}

describe('delegation projections (T-09/T-10)', () => {
  it('caps job cards at 10 per run and reports the omitted count', () => {
    const jobs = Array.from({ length: 13 }, (_, i) => job({ id: `j${i}` }));
    const capped = capRunJobs(jobs);
    assert.equal(capped.jobs.length, JOB_RECORDS_PER_RUN_CAP);
    assert.equal(capped.omitted, 3);
    assert.equal(capped.jobs[9].id, 'j9');
    assert.deepEqual(capRunJobs([]), { jobs: [], omitted: 0 });
    assert.equal(capRunJobs(jobs.slice(0, 10)).omitted, 0);
  });

  it('Stop label tracks settlement: Stop → Stopping… → gone', () => {
    assert.equal(jobStopLabel('running'), 'Stop');
    assert.equal(jobStopLabel('stopping'), 'Stopping…');
    assert.equal(jobStopLabel('completed'), null);
    assert.equal(jobStopLabel('failed'), null);
  });

  it('unread marker only for settled-unreported jobs', () => {
    assert.equal(jobIsUnread(job({ state: 'completed', reported: false })), true);
    assert.equal(jobIsUnread(job({ state: 'failed', reported: false })), true);
    assert.equal(jobIsUnread(job({ state: 'completed', reported: true })), false);
    assert.equal(jobIsUnread(job({ state: 'running', reported: false })), false);
    assert.equal(jobIsUnread(job({ state: 'stopping', reported: false })), false);
  });

  it('output tail keeps the last ≤8192 bytes on code-point boundaries', () => {
    const ascii = 'a'.repeat(9000) + 'END';
    const capped = capJobOutputTail(ascii);
    assert.equal(new TextEncoder().encode(capped).length, JOB_OUTPUT_TAIL_CAP_BYTES);
    assert.ok(capped.endsWith('END'));
    const multi = capJobOutputTail('é'.repeat(5000)); // 2 B each
    assert.ok(new TextEncoder().encode(multi).length <= JOB_OUTPUT_TAIL_CAP_BYTES);
    assert.equal(multi.length, 4096);
    assert.equal(capJobOutputTail('short'), 'short');
    assert.equal(capJobOutputTail(''), '');
  });

  it('roster path comes from supplied fields only', () => {
    const base: RunRecord = { runId: 'r1', root: '/root', state: 'running', depthFloor: 0, jobs: [] };
    assert.equal(runDisplayPath({ ...base, worktreePath: '/fleet/a' }), '/fleet/a');
    assert.equal(runDisplayPath(base), '/root');
    assert.equal(runActivityOf(base), 'live');
    assert.equal(runActivityOf({ ...base, activity: 'inactive' }), 'inactive');
  });
});
