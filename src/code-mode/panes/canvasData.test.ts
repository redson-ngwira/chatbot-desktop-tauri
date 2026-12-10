// Pure helpers + fixture invariants for the Canvas demo data.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  KPIS, LATENCY_GROUPS, LATENCY_MAX_MS, LATENCY_SLO_MS, REVENUE_DAYS,
  REVENUE_MAX, REVENUE_ONE_TIME, REVENUE_SUBSCRIPTIONS, TRAFFIC_REGIONS,
  areaPath, barHeights, donutSegments, linePath, linePoints,
} from './canvasData.ts';

describe('fixtures', () => {
  it('KPIs mirror the screenshot values and tones', () => {
    assert.deepEqual(
      KPIS.map((k) => [k.label, k.value, k.tone]),
      [
        ['Gross revenue', '$48.2k', 'green'],
        ['Orders', '1,284', 'dark'],
        ['Refund rate', '2.4%', 'orange'],
        ['Uptime', '99.94%', 'green'],
      ],
    );
  });

  it('revenue series align Mon–Sun and stay within the $6K axis', () => {
    assert.equal(REVENUE_DAYS.length, 7);
    assert.equal(REVENUE_SUBSCRIPTIONS.length, REVENUE_DAYS.length);
    assert.equal(REVENUE_ONE_TIME.length, REVENUE_DAYS.length);
    for (const v of [...REVENUE_SUBSCRIPTIONS, ...REVENUE_ONE_TIME]) {
      assert.ok(v >= 0 && v <= REVENUE_MAX, `${v} within [0, ${REVENUE_MAX}]`);
    }
  });

  it('traffic regions sum to 100%', () => {
    assert.equal(TRAFFIC_REGIONS.reduce((s, r) => s + r.pct, 0), 100);
  });

  it('latency has six groups under the axis max, SLO inside range', () => {
    assert.equal(LATENCY_GROUPS.length, 6);
    assert.ok(LATENCY_SLO_MS > 0 && LATENCY_SLO_MS < LATENCY_MAX_MS);
    for (const g of LATENCY_GROUPS) {
      assert.ok(g.p50 > 0 && g.p95 >= g.p50 && g.p95 <= LATENCY_MAX_MS);
    }
  });
});

describe('linePoints', () => {
  it('spreads x evenly and inverts y against the baseline', () => {
    assert.deepEqual(linePoints([0, 3000, 6000], 200, 100, 6000), [
      { x: 0, y: 100 },
      { x: 100, y: 50 },
      { x: 200, y: 0 },
    ]);
  });

  it('clamps values above max and below zero', () => {
    assert.deepEqual(linePoints([-50, 99999], 100, 80, 6000), [
      { x: 0, y: 80 },
      { x: 100, y: 0 },
    ]);
  });

  it('centres a single point and returns [] for empty/degenerate input', () => {
    assert.deepEqual(linePoints([3000], 200, 100, 6000), [{ x: 100, y: 50 }]);
    assert.deepEqual(linePoints([], 200, 100, 6000), []);
    assert.deepEqual(linePoints([1, 2], 0, 100, 6000), []);
    assert.deepEqual(linePoints([1, 2], 200, 0, 6000), []);
  });
});

describe('linePath / areaPath', () => {
  it('builds polyline and closed area paths', () => {
    const pts = [{ x: 0, y: 90 }, { x: 50, y: 40 }, { x: 100, y: 60 }];
    assert.equal(linePath(pts), 'M0,90 L50,40 L100,60');
    assert.equal(areaPath(pts, 100), 'M0,90 L50,40 L100,60 L100,100 L0,100 Z');
    assert.equal(linePath([]), '');
    assert.equal(areaPath([], 100), '');
  });
});

describe('donutSegments', () => {
  it('partitions the circumference proportionally with cumulative offsets', () => {
    const segs = donutSegments(
      [{ label: 'a', pct: 50 }, { label: 'b', pct: 25 }, { label: 'c', pct: 25 }],
      50,
    );
    const c = Math.round(2 * Math.PI * 50 * 100) / 100;
    assert.equal(segs[0].circumference, c);
    assert.deepEqual(segs.map((s) => s.dash), [157.08, 78.54, 78.54]);
    assert.deepEqual(segs.map((s) => s.offset), [0, -157.08, -235.62]);
    assert.ok(Math.abs(segs.reduce((s, x) => s + x.dash, 0) - c) < 0.02);
  });

  it('normalises by the region total, not a hard-coded 100', () => {
    const segs = donutSegments([{ label: 'a', pct: 1 }, { label: 'b', pct: 3 }], 10);
    assert.deepEqual(segs.map((s) => s.dash), [15.71, 47.12]);
  });

  it('returns [] for zero total or radius', () => {
    assert.deepEqual(donutSegments([{ label: 'a', pct: 0 }], 10), []);
    assert.deepEqual(donutSegments(TRAFFIC_REGIONS, 0), []);
  });
});

describe('barHeights', () => {
  it('scales linearly and clamps to [0, height]', () => {
    assert.deepEqual(barHeights([0, 100, 200, 400], 200, 100), [0, 50, 100, 100]);
    assert.deepEqual(barHeights([-10], 200, 100), [0]);
  });

  it('returns zeros for non-positive max or height', () => {
    assert.deepEqual(barHeights([1, 2], 0, 100), [0, 0]);
    assert.deepEqual(barHeights([1, 2], 200, 0), [0, 0]);
  });

  it('SLO fraction sits at 75% of the latency axis', () => {
    assert.deepEqual(barHeights([LATENCY_SLO_MS], LATENCY_MAX_MS, 100), [75]);
  });
});
