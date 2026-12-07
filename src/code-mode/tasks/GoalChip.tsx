// Goal chip (T-16): objective short label (full text in the title),
// phase label, blocked reason, and `Round n/max` text when the seam
// supplies both numbers — never a percentage. Activation is never
// persisted: the chip loads disarmed on every mount/goal change and
// only the explicit Resume gesture re-arms. Pause/Resume/Edit/Clear
// disable on first click while a save is pending; save failures
// (including CAS-style revision conflicts) surface inline. Renders
// nothing when no goal is recorded or the goal is complete.

import { useEffect, useReducer, useRef, useState } from 'react';
import {
  deriveGoalChipModel, goalArmingReducer, goalSaveErrorMessage, goalTextOf,
  initialGoalArming, shortObjective,
  type GoalChipGoal, type GoalSaveResult,
} from './goalModel.ts';

export interface GoalChipProps {
  goal: GoalChipGoal | null | undefined;
  /** Identity for re-disarming on task/goal change (load gesture). */
  taskId?: string;
  /** Persisted goal seam (session S2-22 setGoal); null clears. */
  onSaveGoal?(text: string | null): GoalSaveResult | Promise<GoalSaveResult>;
  /** Parent re-arm hook fired by the explicit Resume gesture. */
  onResume?(): void;
  onPause?(): void;
  /** Only a top-level interactive run may resume/complete a goal. */
  canResumeComplete?: boolean;
}

export function GoalChip(props: GoalChipProps) {
  const [state, dispatch] = useReducer(goalArmingReducer, initialGoalArming);
  const [draft, setDraft] = useState('');
  const objective = goalTextOf(props.goal);
  const updatedAt = props.goal?.updatedAt;
  const loadKey = `${props.taskId ?? ''}::${updatedAt ?? ''}::${objective}`;
  const loadedKeyRef = useRef(loadKey);
  useEffect(() => {
    if (loadedKeyRef.current !== loadKey) {
      loadedKeyRef.current = loadKey;
      dispatch({ type: 'reset' });
    }
  }, [loadKey]);

  const model = deriveGoalChipModel(props.goal, state.armed);
  if (!model.visible) return null;

  const resumeBlocked = props.canResumeComplete === false;
  const submitSave = async (text: string | null): Promise<void> => {
    if (state.pending || props.onSaveGoal === undefined) return;
    dispatch({ type: 'submit-start' });
    try {
      const result = await props.onSaveGoal(text);
      const error = goalSaveErrorMessage(result);
      dispatch(error === null ? { type: 'submit-ok' } : { type: 'submit-error', error });
    } catch {
      dispatch({
        type: 'submit-error',
        error: 'Goal not saved — reload and try again.',
      });
    }
  };

  return (
    <section className="cm-tasks-goal" aria-label="Goal" data-phase={model.phaseLabel}>
      <p className="cm-tasks-goal-line">
        <span className="cm-tasks-goal-label">Goal</span>
        <span className="cm-tasks-goal-objective" title={model.objective}>
          {shortObjective(model.objective)}
        </span>
        {model.roundLabel !== null ? (
          <span className="cm-tasks-goal-round">{model.roundLabel}</span>
        ) : null}
        {model.phaseLabel !== null ? (
          <span className="cm-tasks-goal-phase">{model.phaseLabel}</span>
        ) : null}
      </p>
      {model.blockedReason !== null ? (
        <p className="cm-tasks-goal-blocked" role="status">{model.blockedReason}</p>
      ) : null}
      {state.editing ? (
        <form className="cm-tasks-goal-edit"
          onSubmit={(e) => { e.preventDefault(); void submitSave(draft.trim() === '' ? null : draft.trim()); }}>
          <label className="cm-tasks-sr" htmlFor="cm-goal-edit-input">Goal objective</label>
          <input id="cm-goal-edit-input" className="cm-tasks-goal-input" value={draft}
            disabled={state.pending} autoFocus
            onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="cm-tasks-mini" disabled={state.pending || props.onSaveGoal === undefined}>
            Save goal
          </button>
          <button type="button" className="cm-tasks-mini" disabled={state.pending}
            onClick={() => dispatch({ type: 'edit-cancel' })}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="cm-tasks-goal-controls">
          {model.showResume ? (
            <button type="button" className="cm-tasks-mini" disabled={state.pending || resumeBlocked}
              title={resumeBlocked ? 'Only a top-level interactive run can resume a goal.' : 'Resume this goal'}
              onClick={() => { dispatch({ type: 'resume' }); props.onResume?.(); }}>
              Resume
            </button>
          ) : null}
          {model.showPause ? (
            <button type="button" className="cm-tasks-mini" disabled={state.pending}
              onClick={() => { dispatch({ type: 'pause' }); props.onPause?.(); }}>
              Pause
            </button>
          ) : null}
          <button type="button" className="cm-tasks-mini"
            disabled={state.pending || props.onSaveGoal === undefined}
            title={props.onSaveGoal === undefined ? 'Goal editing is wired by the session host.' : 'Edit goal'}
            onClick={() => { setDraft(objective); dispatch({ type: 'edit-start' }); }}>
            Edit
          </button>
          <button type="button" className="cm-tasks-mini cm-tasks-mini--danger"
            disabled={state.pending || props.onSaveGoal === undefined}
            title={props.onSaveGoal === undefined ? 'Clearing is wired by the session host.' : 'Clear goal'}
            onClick={() => { void submitSave(null); }}>
            Clear
          </button>
          {state.pending ? <span className="cm-tasks-hint" role="status">Saving…</span> : null}
        </div>
      )}
      {state.error !== null ? (
        <p className="cm-tasks-goal-error" role="alert">{state.error}</p>
      ) : null}
    </section>
  );
}
