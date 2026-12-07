// Seven-gate browser-control checklist (V-12/G-51; PLAN F11-T2,
// sequenced F20-T2 on RP-U10). Pure state only: agent tools stay
// disabled and no T2 claim is made until every gate carries passing
// evidence. A failed experiment leg reads `unavailable-by-platform`
// as a recorded finding — never a claim, never a silent pass.

export type GateId = 'g1' | 'g2' | 'g3' | 'g4' | 'g5' | 'g6' | 'g7';
export type GateVerdict = 'pass' | 'blocked' | 'unavailable-by-platform' | 'not-run';

export interface GateDef { id: GateId; title: string; requirement: string }

export const GATE_DEFS: readonly GateDef[] = [
  {
    id: 'g1', title: 'Separate browser process + closed action enum',
    requirement: 'Rust-owned closed action enum only; no model-supplied JS string; evaluate/run_code default-off and separately approved (RCE-equivalent).',
  },
  {
    id: 'g2', title: 'Origin + action-class policy on every navigation',
    requirement: 'Rechecked on every navigation/redirect/popup; hard escalation for submit/pay/upload/delete and credential fields; login/CAPTCHA = pause-for-human, never agent-entered passwords/OTPs.',
  },
  {
    id: 'g3', title: 'Tab ownership + budgets',
    requirement: 'Agent tabs only, never close user tabs; visible agent cursor/badge; global stop; per-run action/time/token budgets with a hard stop independent of model output.',
  },
  {
    id: 'g4', title: 'Isolated profile policy',
    requirement: 'Isolated-by-default profile with wipe affordance; never copy the user Chrome profile.',
  },
  {
    id: 'g5', title: 'Observation budget + injection fixtures',
    requirement: 'Truncation/console gating/secret redaction (defence in depth); hidden-text, redirect-to-evil-origin and fake-login injection fixtures passing in CI.',
  },
  {
    id: 'g6', title: 'Sandbox + audit controls',
    requirement: 'Sandboxed process, downloads denied, upload allowlist, idle reaping, audit log (tool+origin+target, secrets excluded).',
  },
  {
    id: 'g7', title: 'Scope: Code workspace only',
    requirement: 'Browser actuation exists only inside the Code workspace; hosted T3 rejected on free-tier cost; no CDP parity claimed for Tauri webviews.',
  },
];

export interface GateResult {
  id: GateId;
  title: string;
  verdict: GateVerdict;
  evidenceRef?: string;
  note: string;
}

export interface GateEvidence {
  gateId: GateId;
  evidenceRef: string;
  result: 'pass' | 'fail' | 'unavailable-by-platform';
  note?: string;
}

const DEFAULT_NOTES: Record<GateId, string> = {
  g1: 'No separate-process prototype evidence recorded.',
  g2: 'No origin/action policy evidence recorded.',
  g3: 'No tab-ownership/budget prototype evidence recorded.',
  g4: 'No isolated-profile evidence recorded.',
  g5: 'Injection fixtures not recorded as passing in CI.',
  g6: 'No sandbox/audit controls evidence recorded.',
  g7: 'Workspace scope is a policy statement until the prototype lands.',
};

/** Every gate starts honest: not-run, with its missing evidence named. */
export function defaultGateResults(): GateResult[] {
  return GATE_DEFS.map((def) => ({
    id: def.id, title: def.title, verdict: 'not-run' as const, note: DEFAULT_NOTES[def.id],
  }));
}

export function evaluateGates(evidence: readonly GateEvidence[]): GateResult[] {
  const byId = new Map(evidence.map((e) => [e.gateId, e]));
  return GATE_DEFS.map((def) => {
    const item = byId.get(def.id);
    if (item === undefined) {
      return { id: def.id, title: def.title, verdict: 'not-run' as const, note: DEFAULT_NOTES[def.id] };
    }
    const verdict: GateVerdict = item.result === 'pass' ? 'pass'
      : item.result === 'unavailable-by-platform' ? 'unavailable-by-platform' : 'blocked';
    return {
      id: def.id, title: def.title, verdict, evidenceRef: item.evidenceRef,
      note: item.note ?? (verdict === 'pass'
        ? 'Evidence recorded.'
        : verdict === 'unavailable-by-platform'
          ? 'Unavailable by platform — recorded finding, not a claim.'
          : 'Gate evidence failed; agent tools stay disabled.'),
    };
  });
}

/** T2 is claimable only when ALL seven gates pass (B14). */
export function t2ClaimAllowed(results: readonly GateResult[]): boolean {
  return results.length === GATE_DEFS.length && results.every((r) => r.verdict === 'pass');
}

export function gateSummary(results: readonly GateResult[]): string {
  const passed = results.filter((r) => r.verdict === 'pass').length;
  if (t2ClaimAllowed(results)) return '7/7 gates passed — agent browser control may be enabled.';
  return `${passed}/7 gates passed — agent browser control stays disabled; no T2 claim.`;
}

export type ProbeLegState = 'pass' | 'fail' | 'unavailable-by-platform' | 'not-run';

export interface ProbeLeg { id: string; label: string; state: ProbeLegState; note: string }

/** E1 per-platform Wry probe legs + E2 token measurement (V-12a/b). */
export const DEFAULT_PROBE_LEGS: readonly ProbeLeg[] = [
  { id: 'e1-screenshot', label: 'E1 screenshot probe', state: 'not-run', note: 'Not run on this platform.' },
  { id: 'e1-console', label: 'E1 console probe', state: 'not-run', note: 'Not run on this platform.' },
  { id: 'e1-a11y', label: 'E1 accessibility probe', state: 'not-run', note: 'Not run on this platform.' },
  { id: 'e1-cdp', label: 'E1 CDP probe', state: 'not-run', note: 'Not run on this platform.' },
  { id: 'e2-tokens', label: 'E2 tokens/page measurement', state: 'not-run', note: 'Sidecar prototype not measured.' },
];

export function evaluateLegs(
  recorded: readonly { id: string; state: ProbeLegState; evidenceRef?: string; note?: string }[],
): ProbeLeg[] {
  const byId = new Map(recorded.map((r) => [r.id, r]));
  return DEFAULT_PROBE_LEGS.map((leg) => {
    const item = byId.get(leg.id);
    if (item === undefined) return { ...leg };
    return {
      id: leg.id, label: leg.label, state: item.state,
      note: item.note ?? (item.state === 'unavailable-by-platform'
        ? `Unavailable by platform${item.evidenceRef !== undefined ? ` (${item.evidenceRef})` : ''} — recorded finding.`
        : item.evidenceRef !== undefined ? `Evidence: ${item.evidenceRef}` : 'Recorded.'),
    };
  });
}
