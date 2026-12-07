// Account profile/seat control (S-09, S-10). Shell renders the control
// and its visible guard reasons only; the profile choice itself is
// persisted via the session seam (S-10) and switching resets the
// inspector to its default surface in the parent's handler (S-09).
// D-LOCAL=B: there is exactly one account profile kind — NO account-vs-
// local switch exists here, and none may be added. Mode/model controls
// are conversation-owned inside the S-11 slot; this control only
// displays the frozen-per-run mode label the seam hands it.

import { useId } from 'react';

export interface ProfileSwitchBlockState {
  busy?: boolean;
  opening?: boolean;
  staging?: boolean;
  mutating?: boolean;
  dirtyEditor?: boolean;
}

/** Visible/spoken guard reasons for a blocked switch (S-09) — derived
 * from seam facts, rendered as text, never tooltip-only. */
export function profileSwitchBlockers(state: ProfileSwitchBlockState): string[] {
  const blockers: string[] = [];
  if (state.busy) blockers.push('a run is active');
  if (state.opening) blockers.push('a workspace is opening');
  if (state.staging) blockers.push('changes are staging');
  if (state.mutating) blockers.push('a change is being applied');
  if (state.dirtyEditor) blockers.push('an editor has unsaved changes');
  return blockers;
}

export interface ProfileSwitchProps {
  /** Account display name/id supplied by the host/session seam. */
  profileLabel: string;
  /** Seat/capacity label from the account seam, when known. */
  seatLabel?: string;
  /** Named blockers (see profileSwitchBlockers); non-empty blocks. */
  blockers?: readonly string[];
  /** Request a profile switch (session seam owns the outcome). */
  onProfileChange?: () => void;
  switchLabel?: string;
  /** Lifetime label (S-09): the choice applies to this workspace. */
  lifetimeLabel?: string;
  /** Frozen-per-run mode display (session/conversation seam data). */
  modeFrozenLabel?: string;
}

export function ProfileSwitch(props: ProfileSwitchProps) {
  const reasonId = useId();
  const blockers = props.blockers ?? [];
  const blocked = blockers.length > 0 || props.onProfileChange === undefined;
  const reasons = blocked
    ? [...blockers, ...(props.onProfileChange === undefined ? ['account switching is not wired here'] : [])]
    : [];
  const displayLabel = /^[0-9a-f]{32}$/i.test(props.profileLabel) ? 'Account' : props.profileLabel;

  return (
    <div className="cm-profile-switch" data-profile-switch="account">
      <span title={displayLabel !== props.profileLabel ? props.profileLabel : undefined}>
        <strong>{displayLabel}</strong>
      </span>
      {props.seatLabel ? <span data-profile-seat>{props.seatLabel}</span> : null}
      {props.modeFrozenLabel ? (
        <span data-mode-frozen-per-run>{props.modeFrozenLabel}</span>
      ) : null}
      <button
        type="button"
        className="cm-btn"
        disabled={blocked}
        aria-describedby={reasons.length > 0 ? reasonId : undefined}
        onClick={props.onProfileChange}
      >
        {props.switchLabel ?? 'Switch account'}
      </button>
      {reasons.length > 0 ? (
        <p className="cm-profile-blockers" id={reasonId} role="status">
          Switch blocked: {reasons.join('; ')}.
        </p>
      ) : null}
      {props.lifetimeLabel ? (
        <span className="cm-profile-lifetime">
          {props.lifetimeLabel}
        </span>
      ) : null}
    </div>
  );
}
