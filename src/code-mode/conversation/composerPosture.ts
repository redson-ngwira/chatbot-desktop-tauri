// Composer postures + seat swap + hint (C-10/C-38/C-39; split from
// SubmitPlanner.ts for the file-size budget). Pure derivations:
// inert/blocked/ready/busy/settling/retrying, with disabled-Send
// reasons always in text and satisfying controls named.

// --- Composer postures (C-38/C-39) ----------------------------------

export const SETTLING_REASON = 'Still settling your previous session.';

export type ComposerPosture =
  | 'inert' | 'blocked' | 'ready' | 'busy' | 'settling' | 'retrying';

export type SatisfyingControl = 'open-folder' | 'model-seat' | 'refresh-models';

export interface PostureInput {
  hasFolder: boolean;
  /** Catalogue loaded with at least one usable model. */
  hasCatalogModel: boolean;
  busy: boolean;
  /** Session replay in flight (C-39b). */
  settling?: boolean;
  /** Summary proves the session is blank (settling exemption). */
  blankProven?: boolean;
  retrying?: { causeClass: string; attempt: number; maxAttempts: number; countdownLabel?: string } | null;
}

export interface PostureView {
  posture: ComposerPosture;
  placeholder: string;
  /** Inline reason text (never tooltip-only, C-38). */
  reason?: string;
  /** Non-null exactly when Send must refuse, naming why. */
  sendDisabledReason: string | null;
  satisfyingControls: SatisfyingControl[];
  /** Activity-line text for the retrying posture (C-39c). */
  retryLabel?: string;
}

export function deriveComposerPosture(input: PostureInput): PostureView {
  if (input.settling === true && input.blankProven !== true) {
    return {
      posture: 'settling', placeholder: 'Settling session…',
      reason: SETTLING_REASON, sendDisabledReason: SETTLING_REASON,
      satisfyingControls: [],
    };
  }
  if (!input.hasFolder) {
    const reason = 'No folder is open. Open a folder to start — your draft is preserved.';
    return {
      posture: 'inert', placeholder: 'Choose a workspace…', reason,
      sendDisabledReason: reason, satisfyingControls: ['open-folder'],
    };
  }
  if (!input.hasCatalogModel) {
    const reason = 'No model is available yet. Choose a model or refresh the model list.';
    return {
      posture: 'blocked', placeholder: 'Choose a model…', reason,
      sendDisabledReason: reason,
      satisfyingControls: ['model-seat', 'refresh-models'],
    };
  }
  if (input.retrying !== null && input.retrying !== undefined) {
    const r = input.retrying;
    const retryLabel =
      `Retrying (${r.causeClass}) — attempt ${r.attempt}/${r.maxAttempts}` +
      (r.countdownLabel !== undefined && r.countdownLabel !== ''
        ? ` — ${r.countdownLabel}` : '');
    return {
      posture: 'retrying', placeholder: 'Message…',
      sendDisabledReason: null, satisfyingControls: [], retryLabel,
    };
  }
  if (input.busy) {
    return {
      posture: 'busy', placeholder: 'Queue a follow-up…',
      sendDisabledReason: null, satisfyingControls: [],
    };
  }
  return {
    posture: 'ready', placeholder: 'Message…',
    sendDisabledReason: null, satisfyingControls: [],
  };
}

// --- Seat swap + hint (C-10) ------------------------------------------

export type PrimarySeat = 'send' | 'queue' | 'stop';

export function composerSeat(input: {
  busy: boolean; actionable: boolean;
}): { primary: PrimarySeat; primaryLabel: string; stopReachable: boolean } {
  if (!input.busy) {
    return { primary: 'send', primaryLabel: 'Send', stopReachable: false };
  }
  if (!input.actionable) {
    return { primary: 'stop', primaryLabel: 'Stop', stopReachable: true };
  }
  return { primary: 'queue', primaryLabel: 'Queue', stopReachable: true };
}

/** Hint rendered from the same state that handles the key (C-10). */
export function submitHint(input: {
  busy: boolean; actionable: boolean; posture: ComposerPosture;
  text: string;
}): string {
  if (input.posture === 'inert') return 'Open a folder to enable sending.';
  if (input.posture === 'blocked') return 'Choose a model to enable sending.';
  if (input.posture === 'settling') return SETTLING_REASON;
  const bang = input.text.trimStart().startsWith('!')
    ? ' A leading “!” is sent as literal text, not run as a shell command.'
    : '';
  if (!input.busy) return `Enter to send · Shift+Enter for a new line.${bang}`;
  if (!input.actionable) return `Esc or Stop to interrupt the current response.${bang}`;
  return `Enter queues · Ctrl/⌘+Enter steers at the next step.${bang}`;
}

