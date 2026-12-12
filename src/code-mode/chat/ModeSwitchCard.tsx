// Model-proposed mode switch card (Cursor screenshots
// 23_05_32/23_05_38): while proposed, an orange-eyebrow card with
// the model's reason, an "Always ask" preference dropdown, Skip,
// and an orange Switch button over a draining countdown bar. Once
// decided (host settles the same message id), it collapses to the
// quiet settled line ("Switched to Plan Mode" + reason).
import { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, ChevronDown } from 'lucide-react';
import type { ChatMessage } from '../app/data.ts';
import {
  agentDecideModeSwitch, agentModeSwitchPreferenceGet, agentModeSwitchPreferenceSet,
  type ModeSwitchDecision, type ModeSwitchPreference,
} from '../bridge/ports/modeSwitch.ts';

type ModeSwitchMessage = Extract<ChatMessage, { kind: 'mode-switch' }>;

/** Matches the host gate timeout (mode_switch.rs). */
export const MODE_SWITCH_COUNTDOWN_MS = 20_000;

const PREFERENCES: { value: ModeSwitchPreference; label: string }[] = [
  { value: 'always-ask', label: 'Always ask' },
  { value: 'ask-once', label: 'Ask once per session' },
  { value: 'auto-switch', label: 'Switch automatically' },
];

export default function ModeSwitchCard({
  message,
  sessionId,
}: {
  message: ModeSwitchMessage;
  sessionId?: string | null;
}) {
  const targetLabel = message.target === 'plan' ? 'Plan Mode' : message.target;
  const [decided, setDecided] = useState<ModeSwitchDecision | null>(null);
  const [preference, setPreference] = useState<ModeSwitchPreference>('always-ask');
  const [remaining, setRemaining] = useState(MODE_SWITCH_COUNTDOWN_MS);
  const sent = useRef(false);

  useEffect(() => {
    agentModeSwitchPreferenceGet().then(setPreference).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (message.state !== 'proposed' || decided) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setRemaining(Math.max(0, MODE_SWITCH_COUNTDOWN_MS - (Date.now() - started)));
    }, 100);
    return () => window.clearInterval(timer);
  }, [message.state, decided]);

  const decide = (decision: ModeSwitchDecision) => {
    if (decided || sent.current || !sessionId) return;
    sent.current = true;
    setDecided(decision);
    agentDecideModeSwitch({ sessionId, decision }).catch(() => {
      sent.current = false;
      setDecided(null);
    });
  };

  if (message.state !== 'proposed') {
    const verb = message.state === 'switched' ? 'Switched to' : 'Skipped switching to';
    return (
      <div className="cm-mode-switch cm-mode-switch-settled">
        <ArrowRightLeft size={13} aria-hidden className="cm-mode-switch-icon" />
        <span>
          {verb} <span className="cm-mode-switch-target">{targetLabel}</span>
          {message.reason ? <span className="cm-mode-switch-reason">{message.reason}</span> : null}
        </span>
      </div>
    );
  }

  const pct = Math.round((remaining / MODE_SWITCH_COUNTDOWN_MS) * 100);
  return (
    <div className="cm-mode-switch" role="group" aria-label={`Switch to ${targetLabel}?`}>
      <div className="cm-mode-switch-head">
        <ArrowRightLeft size={13} aria-hidden className="cm-mode-switch-icon" />
        <span>
          Switch to <span className="cm-mode-switch-target">{targetLabel}</span>?
        </span>
      </div>
      {message.reason ? <p className="cm-mode-switch-body">{message.reason}</p> : null}
      <div className="cm-mode-switch-actions">
        <label className="cm-mode-switch-pref">
          <select
            aria-label="When to ask about switching modes"
            value={preference}
            onChange={(event) => {
              const next = event.target.value as ModeSwitchPreference;
              setPreference(next);
              agentModeSwitchPreferenceSet(next).catch(() => undefined);
            }}
          >
            {PREFERENCES.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <ChevronDown size={12} aria-hidden />
        </label>
        <span className="cm-mode-switch-spacer" />
        <button
          type="button"
          className="cm-mode-switch-skip"
          disabled={decided !== null || !sessionId}
          onClick={() => decide('skip')}
        >
          Skip
        </button>
        <button
          type="button"
          className="cm-mode-switch-switch"
          disabled={decided !== null || !sessionId}
          onClick={() => decide('switch')}
        >
          {decided === 'switch' ? 'Switching…' : 'Switch'}
          <kbd>Ctrl+⏎</kbd>
        </button>
      </div>
      <div className="cm-mode-switch-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
