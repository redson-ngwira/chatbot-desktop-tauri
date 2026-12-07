// User terminal pane (V-01…V-05, V-15/V-16, V-19, V-21, V-23;
// PLAN F11-T1). Thin render over useTerminalSurface.ts (state +
// xterm lifecycle) and TerminalLifecycle.ts (pure derivations).
// Agent PTY is F20/V-06 and is never modelled here; there is no
// agent path to terminal_write in this folder (V-05, B7).

import {
  canAddTab, inputSuspended, phaseLabel, shellProfileLabel,
} from './TerminalLifecycle.ts';
import { useTerminalSurface, type TerminalSurfaceProps } from './useTerminalSurface.ts';
import './verification.css';

export type { TerminalSurfaceProps };
export { useTerminalSurface };

export function TerminalSurface(props: TerminalSurfaceProps) {
  const s = useTerminalSurface(props);
  return (
    <div className="cm-ver-term" onKeyDownCapture={s.onChord} data-testid="terminal-surface">
      <div className="cm-ver-term-head">
        <div className="cm-ver-tabs" role="tablist" aria-label="Terminal sessions">
          {s.tabs.map((tab) => (
            <span key={tab.key} className={`cm-ver-tab${tab.key === s.activeKey ? ' is-active' : ''}`}>
              <button type="button" role="tab" aria-selected={tab.key === s.activeKey}
                onClick={() => s.setActiveKey(tab.key)}>
                <span aria-hidden="true">{tab.phase === 'busy' || props.visible === false ? '● ' : ''}</span>
                {shellProfileLabel(tab)?.split('/').pop() ?? 'Terminal'} · {phaseLabel(tab)}
                {tab.preserved ? ' · preserved' : ''}
              </button>
              <button type="button" className="cm-ver-tab-x"
                aria-label={`Close terminal (${phaseLabel(tab)})`}
                onClick={() => void s.closeTab(tab)}>×</button>
            </span>
          ))}
        </div>
        <button type="button" className="cm-ver-btn" onClick={() => void s.addTab()}
          disabled={!canAddTab(s.tabs)} title={canAddTab(s.tabs) ? 'New terminal' : 'At most 4 terminals'}>
          + Terminal
        </button>
        {s.shellLabel ? <span className="cm-ver-note">{s.shellLabel}</span> : null}
      </div>
      {s.tabs.length === 0 ? (
        <p className="cm-ver-empty" role="status">
          No terminal sessions. App restart destroys sessions — nothing is restored and no daemon persistence is claimed.
        </p>
      ) : null}
      {s.tabs.map((tab) => (
        <div key={tab.key} className="cm-ver-term-host" hidden={tab.key !== s.activeKey}
          ref={(el) => s.setHost(tab.key, el)}>
          {inputSuspended(tab) && tab.phase === 'closing'
            ? <span className="cm-ver-note">{phaseLabel(tab)}</span> : null}
        </div>
      ))}
      {s.error !== null ? <p className="cm-ver-error" role="alert">{s.error}</p> : null}
      <div className="cm-ver-term-foot">
        {props.outputSource === undefined && s.activeTab ? (
          <span className="cm-ver-note">
            Live output unavailable: the bridge has no terminal output poll command yet (host poll/transcript are Rust-core seams).
          </span>
        ) : null}
        <button type="button" className="cm-ver-btn"
          onClick={() => { if (s.mention) props.onTerminalMention?.(s.mention); }}
          disabled={s.mention === null} title="Reference this terminal from the composer (@ seam, V-23)">
          Mention terminal
        </button>
        <span className="cm-ver-note">⌘/Ctrl+L sends the terminal selection to the composer.</span>
      </div>
      {s.pendingScope !== null ? (
        <div className="cm-ver-dialog" role="alertdialog" aria-label="Terminal scope change">
          <p>Switching project/profile changes the terminal scope. Live shells keep running unless you close them.</p>
          <div className="cm-ver-row">
            <button type="button" className="cm-ver-btn" onClick={() => s.decideScope('preserve')}>
              Keep terminals (preserve)
            </button>
            <button type="button" className="cm-ver-btn" onClick={() => s.decideScope('close-all')}>
              Close terminals and switch
            </button>
            <button type="button" className="cm-ver-btn" onClick={() => s.decideScope('cancel')}>
              Stay on this project
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
