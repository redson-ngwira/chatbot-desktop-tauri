// Goal-chip model (tasks spec T-16; PLAN F10 via session S2-22).
// The landed S2-22 record is intentionally minimal ({ text,
// updatedAt }): phase / revision / round fields appear here only
// when a future seam supplies them — they are never invented, and
// no completion percentage is ever derived. Activation is never
// persisted: every load starts disarmed and only an explicit human
// Resume gesture re-arms (initialGoalArming.armed === false).

export type GoalPhase = 'active' | 'paused' | 'blocked' | 'complete';

/** Superset projection: landed record fields plus optional seam extras. */
export interface GoalChipGoal {
  text?: string;
  objective?: string;
  phase?: GoalPhase;
  revision?: number;
  round?: number;
  maxRounds?: number;
  blockedReason?: string;
  updatedAt?: number;
}

export function goalTextOf(goal: GoalChipGoal | null | undefined): string {
  if (goal === null || goal === undefined) return '';
  const raw = goal.objective ?? goal.text ?? '';
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
}

/** Short label for the chip; the full text rides the title tooltip. */
export function shortObjective(text: string, maxChars = 56): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxChars) return collapsed;
  return `${collapsed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/** `Round n/max` text only when the seam supplies both numbers. */
export function roundLabel(goal: GoalChipGoal | null | undefined): string | null {
  if (goal === null || goal === undefined) return null;
  const round = goal.round;
  const max = goal.maxRounds;
  if (
    typeof round !== 'number' || !Number.isFinite(round)
    || typeof max !== 'number' || !Number.isFinite(max)
    || max < 1 || round < 1
  ) {
    return null;
  }
  return `Round ${Math.floor(round)}/${Math.floor(max)}`;
}

const PHASE_LABELS: Record<GoalPhase, string> = {
  active: 'Active', paused: 'Paused', blocked: 'Blocked', complete: 'Complete',
};

export interface GoalChipModel {
  visible: boolean;
  objective: string;
  shortLabel: string;
  phaseLabel: string | null;
  roundLabel: string | null;
  blockedReason: string | null;
  armed: boolean;
  showResume: boolean;
  showPause: boolean;
}

export function deriveGoalChipModel(
  goal: GoalChipGoal | null | undefined,
  armed: boolean,
): GoalChipModel {
  const objective = goalTextOf(goal);
  const hidden: GoalChipModel = {
    visible: false, objective, shortLabel: shortObjective(objective),
    phaseLabel: null, roundLabel: null, blockedReason: null,
    armed, showResume: false, showPause: false,
  };
  if (objective === '' || goal?.phase === 'complete') return hidden;
  const phase: GoalPhase = goal?.phase ?? (armed ? 'active' : 'paused');
  return {
    ...hidden,
    visible: true,
    phaseLabel: PHASE_LABELS[phase],
    roundLabel: roundLabel(goal),
    blockedReason: phase === 'blocked' ? (goal?.blockedReason ?? null) : null,
    showResume: !armed,
    showPause: armed,
  };
}

// --- Arming reducer: disarmed on load, disable-on-first-click --------

export interface GoalArmingState {
  armed: boolean;
  pending: boolean;
  editing: boolean;
  error: string | null;
}

/** Load state: disarmed, never auto-resumed (T-16 rejected form). */
export const initialGoalArming: GoalArmingState = {
  armed: false, pending: false, editing: false, error: null,
};

export type GoalArmingAction =
  | { type: 'resume' }
  | { type: 'pause' }
  | { type: 'edit-start' }
  | { type: 'edit-cancel' }
  | { type: 'submit-start' }
  | { type: 'submit-ok' }
  | { type: 'submit-error'; error: string }
  | { type: 'reset' };

export function goalArmingReducer(
  state: GoalArmingState,
  action: GoalArmingAction,
): GoalArmingState {
  switch (action.type) {
    case 'reset':
      return initialGoalArming;
    case 'resume':
      // First click wins: a second resume while pending is a no-op.
      return state.pending ? state : { ...state, armed: true, error: null };
    case 'pause':
      return state.pending ? state : { ...state, armed: false, error: null };
    case 'edit-start':
      return state.pending ? state : { ...state, editing: true, error: null };
    case 'edit-cancel':
      return { ...state, editing: false, error: null };
    case 'submit-start':
      return state.pending ? state : { ...state, pending: true, error: null };
    case 'submit-ok':
      return { ...state, pending: false, editing: false, error: null };
    case 'submit-error':
      return { ...state, pending: false, error: action.error };
  }
}

/**
 * Inline error for a save result. The landed seam resolves boolean;
 * a future CAS seam may resolve a code/message object or string —
 * all surface inline, never silently.
 */
export function goalSaveErrorMessage(result: unknown): string | null {
  if (result === true || result === undefined || result === null) return null;
  if (result === false) {
    return 'Goal not saved — it may have changed elsewhere (revision conflict). Reload and try again.';
  }
  if (typeof result === 'string') return result === '' ? null : result;
  if (typeof result === 'object') {
    const record = result as { ok?: unknown; error?: unknown; code?: unknown; message?: unknown };
    if (record.ok === true) return null;
    if (typeof record.code === 'string' && record.code !== '') return record.code;
    if (typeof record.error === 'string' && record.error !== '') return record.error;
    if (typeof record.message === 'string' && record.message !== '') return record.message;
    return 'Goal not saved — reload and try again.';
  }
  return 'Goal not saved — reload and try again.';
}

export type GoalSaveResult = boolean | string | { ok: boolean; error?: string; code?: string } | void;
