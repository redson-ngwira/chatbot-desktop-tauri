// Derived run-activity line (E10; shell S-26 slot, conversation
// G-47 contract): renders `Working (1m 05s • esc to interrupt)` from
// session facts passed as props — the session owns busy/live-tool/
// approval state, this component owns only its rendering and the
// 1 s tick, which runs only while a run is active (never idle).
// Text is derived in one place (`RunActivityModel.deriveRunActivity`)
// from `(busy, liveTool.state, approvals)`, never hand-set strings.
// Motion: `data-state="running"` only, static under the OS
// reduced-motion setting (E11 — no in-app toggle).

import { useEffect, useState } from 'react';
import {
  RUN_ACTIVITY_CSS, RUN_ACTIVITY_TICK_MS, deriveRunActivity,
  runActivityShouldTick, type RunActivityFacts,
} from './RunActivityModel.ts';

export interface RunActivityLineProps
  extends Omit<RunActivityFacts, 'nowMs'> {
  /** Fixed clock for tests/fixtures; omitted ⇒ internal 1 s tick while busy. */
  nowMs?: number;
}

export function RunActivityLine(props: RunActivityLineProps) {
  const [now, setNow] = useState(() => Date.now());
  const ticking = runActivityShouldTick(props) && props.nowMs === undefined;
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), RUN_ACTIVITY_TICK_MS);
    return () => clearInterval(timer);
  }, [ticking]);

  const view = deriveRunActivity({ ...props, nowMs: props.nowMs ?? now });
  if (!view.visible) return null;
  return (
    <div
      className="cm-run-activity"
      data-state={view.dataState}
      data-run-state={view.state}
      role="status"
    >
      <style>{RUN_ACTIVITY_CSS}</style>
      <span className="cm-run-activity-text">{view.text}</span>
      <span className="cm-run-activity-segment">{view.segment}</span>
      {view.extras !== '' ? (
        <span className="cm-run-activity-extras">{view.extras}</span>
      ) : null}
    </div>
  );
}
