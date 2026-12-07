// Browser preview pane (V-07/V-08, V-10/V-11, V-18, V-22;
// PLAN F11-T2). Link-in tier only: loopback admission and the
// origin lock are host decisions (parse_address/classify_navigation
// rechecked on every top-level navigation); this pane drives
// human nav/preset/inspect and renders blocked categories without
// ever echoing the attempted URL. Agent actuation (V-12/T2) is
// absent by design — the seven-gate state from BrowserGate.ts is
// displayed, never bypassed here.
//
// Element pick (V-22): arming asks the host to inject the fixed
// RP-U27 PICKER_SCRIPT on the locked origin; the returned payload is
// mirrored through the host validator shape before it becomes a
// user-selected tray chip (C-53 class), removable before send and
// delivered only with the user's next message. No bridge command
// delivers a pick today, so the `picker` prop is the seam: absent ⇒
// the toggle is honestly disabled instead of faking a pick.

import { useEffect, useState } from 'react';
import {
  codeClosePreview, codeControlPreview, codeInspectPreview, codeOpenPreview,
} from '../bridge/ports/preview.ts';
import type { InspectReport, PreviewOpened } from '../bridge/shapes/preview.ts';
import { gateSummary, t2ClaimAllowed, type GateResult } from './BrowserGate.ts';
import {
  pickToTrayChip, pickerReducer, validatePickPayload,
  type PickerStateKind, type PickerTrayChip,
} from './ElementPicker.ts';
import { PreviewReport } from './PreviewReport.tsx';
import {
  WIDTH_PRESETS, blockedMessage, blockedReasonOf, clampCustomWidth,
  isWildcardBindAddress, pageChangedOf,
} from './PreviewModel.ts';

export interface PreviewPort {
  open(owner: string, project: string, id: string, address: string): Promise<PreviewOpened>;
  control(owner: string, project: string, action: Parameters<typeof codeControlPreview>[0]['action']): Promise<unknown>;
  inspect(owner: string, project: string): Promise<InspectReport>;
  close(owner: string, project: string): Promise<{ closed: boolean }>;
}

const defaultPort: PreviewPort = {
  open: (owner, project, id, address) => codeOpenPreview({ owner, project, id, address }),
  control: (owner, project, action) => codeControlPreview({ owner, project, action }),
  inspect: (owner, project) => codeInspectPreview({ owner, project }),
  close: (owner, project) => codeClosePreview({ owner, project }),
};

export interface BrowserPreviewProps {
  owner: string;
  project: string;
  port?: PreviewPort;
  /** Host picker delivery seam (RP-U27). Absent ⇒ pick disabled. */
  picker?(): Promise<unknown>;
  /** V-22 chip hand-off to the conversation tray (C-53). */
  onPickAttachment?(chip: PickerTrayChip): void;
  /** V-11 report send (untrusted page-derived class, C-53). */
  onSendReport?(text: string): void;
  /** V-12 seven-gate state; T2 copy derives from it, never assumed. */
  gateResults?: readonly GateResult[];
  initialAddress?: string;
}

function newPreviewId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const hex = '0123456789abcdef';
  let id = '';
  for (let i = 0; i < 36; i += 1) {
    id += i === 8 || i === 13 || i === 18 || i === 23 ? '-' : hex[Math.floor(Math.random() * 16)];
  }
  return id;
}

export function BrowserPreview(props: BrowserPreviewProps) {
  const port = props.port ?? defaultPort;
  const [address, setAddress] = useState(props.initialAddress ?? 'localhost:3000');
  const [opened, setOpened] = useState<PreviewOpened | null>(null);
  const [report, setReport] = useState<InspectReport | null>(null);
  const [reportStale, setReportStale] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState(WIDTH_PRESETS[2].name);
  const [customWidth, setCustomWidth] = useState('1280');
  const [pickerState, setPickerState] = useState<PickerStateKind>('idle');
  const [chips, setChips] = useState<PickerTrayChip[]>([]);
  const [busy, setBusy] = useState(false);

  const fail = (e: unknown, fallback: string) => {
    const category = blockedReasonOf(e);
    if (category !== null) { setBlocked(blockedMessage(category)); setError(null); return; }
    if (pageChangedOf(e)) { setBlocked('Page changed — inspect again.'); setError(null); return; }
    setError(`${fallback}: ${e instanceof Error ? e.message : 'unknown error'}`);
    setBlocked(null);
  };

  const open = async () => {
    setBusy(true);
    try {
      const result = await port.open(props.owner, props.project, newPreviewId(), address.trim());
      setOpened(result);
      setReport(null);
      setReportStale(false);
      setBlocked(null);
      setError(null);
      setChips([]);
    } catch (e) { fail(e, 'Could not open preview'); } finally { setBusy(false); }
  };

  const control = async (action: Parameters<PreviewPort['control']>[2]) => {
    setBusy(true);
    try {
      await port.control(props.owner, props.project, action);
      setBlocked(null);
      setError(null);
    } catch (e) { fail(e, 'Preview control failed'); } finally { setBusy(false); }
  };

  const inspect = async () => {
    setBusy(true);
    try {
      const next = await port.inspect(props.owner, props.project);
      setReport(next);
      setReportStale(false);
      setBlocked(null);
      setError(null);
    } catch (e) { fail(e, 'Inspect failed'); } finally { setBusy(false); }
  };

  const close = async () => {
    setBusy(true);
    try {
      await port.close(props.owner, props.project);
      setOpened(null);
      setReport(null);
      setChips([]);
    } catch (e) { fail(e, 'Could not close preview'); } finally { setBusy(false); }
  };

  const applyPreset = (name: string) => {
    setPreset(name);
    const found = WIDTH_PRESETS.find((p) => p.name === name);
    if (!found || opened === null) return;
    setCustomWidth(String(found.width));
    setReportStale((was) => report !== null || was); // V-18 invalidation
    void control({ kind: 'viewport', width: found.width, height: found.height });
  };

  const applyCustom = () => {
    if (opened === null) return;
    setPreset('Custom');
    setReportStale((was) => report !== null || was);
    void control({ kind: 'viewport', width: clampCustomWidth(Number(customWidth)), height: 800 });
  };

  const armPicker = async () => {
    if (props.picker === undefined || opened === null) return;
    setPickerState('armed');
    try {
      const raw = await props.picker();
      const validated = validatePickPayload(raw, opened.origin);
      if (!validated.ok) {
        setError(validated.reason);
        setPickerState('idle');
        return;
      }
      const chip = pickToTrayChip(validated.pick, `pick-${Date.now()}-${chips.length}`);
      setChips((cur) => [...cur, chip]);
      props.onPickAttachment?.(chip);
      setPickerState('picked');
    } catch (e) {
      setPickerState('idle');
      fail(e, 'Element pick failed');
    }
  };

  useEffect(() => {
    if (pickerState !== 'armed') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerState((s) => pickerReducer(s, 'esc'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerState]);

  const t2Allowed = props.gateResults !== undefined && t2ClaimAllowed(props.gateResults);
  const wildBind = isWildcardBindAddress(address);

  return (
    <div className="cm-ver-browser" data-testid="browser-preview">
      <div className="cm-ver-browser-bar">
        <label className="cm-ver-field">
          <span>Address</span>
          <input value={address} onChange={(e) => setAddress(e.target.value)}
            placeholder="localhost:3000" aria-label="Preview address" />
        </label>
        <button type="button" className="cm-ver-btn" onClick={() => void open()} disabled={busy}>
          Open
        </button>
        <button type="button" className="cm-ver-btn" onClick={() => void control({ kind: 'back' })}
          disabled={opened === null || busy}>Back</button>
        <button type="button" className="cm-ver-btn" onClick={() => void control({ kind: 'forward' })}
          disabled={opened === null || busy}>Forward</button>
        <button type="button" className="cm-ver-btn" onClick={() => void control({ kind: 'reload' })}
          disabled={opened === null || busy}>Reload</button>
        <button type="button" className="cm-ver-btn" onClick={() => void control({ kind: 'focus' })}
          disabled={opened === null || busy}>Focus</button>
        <button type="button" className="cm-ver-btn" onClick={() => void inspect()}
          disabled={opened === null || busy}>Inspect</button>
        <button type="button" className="cm-ver-btn" onClick={() => void close()}
          disabled={opened === null || busy}>Close</button>
      </div>
      <div className="cm-ver-browser-bar">
        <label className="cm-ver-field">
          <span>Width preset</span>
          <select value={preset} onChange={(e) => applyPreset(e.target.value)} disabled={opened === null}
            aria-label="Preview width preset">
            {WIDTH_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>{p.name} ({p.width}px)</option>
            ))}
            <option value="Custom">Custom</option>
          </select>
        </label>
        <label className="cm-ver-field">
          <span>Custom width (320–2560)</span>
          <input inputMode="numeric" value={customWidth}
            onChange={(e) => setCustomWidth(e.target.value)} disabled={opened === null}
            aria-label="Custom preview width" />
        </label>
        <button type="button" className="cm-ver-btn" onClick={applyCustom}
          disabled={opened === null || busy}>Apply width</button>
        <button type="button" className="cm-ver-btn"
          onClick={() => { if (pickerState === 'armed') setPickerState(pickerReducer(pickerState, 'esc')); else void armPicker(); }}
          disabled={opened === null || props.picker === undefined}
          title={props.picker === undefined
            ? 'No host picker command on the bridge yet (RP-U27 script+validator landed host-side)'
            : 'Pick one element on the locked origin (Esc cancels)'}
          aria-pressed={pickerState === 'armed'}>
          {pickerState === 'armed' ? 'Cancel pick (Esc)' : 'Pick element'}
        </button>
      </div>
      {opened !== null ? (
        <p className="cm-ver-note" role="status">
          Origin lock: this preview stays on {opened.origin}. Top-level navigation is locked there;
          subresources and subframes follow normal web rules.
          {wildBind ? ' A 0.0.0.0/[::] bind is a distinct origin and is never normalised to localhost.' : ''}
          {pickerState === 'armed' ? ' Pick mode: click one element, or press Esc to exit with nothing inserted.' : ''}
          {pickerState === 'escaped' ? ' Pick cancelled — nothing was inserted.' : ''}
        </p>
      ) : (
        <p className="cm-ver-note">
          Loopback preview only. Bare host:port gets http:// prefixed by the host;
          a 0.0.0.0:&lt;port&gt; bind is admitted as loopback-class under its own origin.
        </p>
      )}
      {blocked !== null ? <p className="cm-ver-error" role="alert">{blocked}</p> : null}
      {error !== null ? <p className="cm-ver-error" role="alert">{error}</p> : null}
      {chips.length > 0 ? (
        <div className="cm-ver-chips" aria-label="User-selected elements">
          {chips.map((chip) => (
            <span key={chip.id} className="cm-ver-chip cm-ver-chip--user-selected">
              <span>{chip.label}</span>
              <span className="cm-ver-chip-prov">user-selected</span>
              <span className="cm-ver-note">{chip.detail}</span>
              <button type="button" className="cm-ver-chip-x" aria-label={`Remove ${chip.label}`}
                onClick={() => setChips((cur) => cur.filter((c) => c.id !== chip.id))}>×</button>
            </span>
          ))}
          <span className="cm-ver-note">Sent only with your next message; removable until then. Images are never included.</span>
        </div>
      ) : null}
      <PreviewReport report={report} stale={reportStale}
        onSendToComposer={props.onSendReport} />
      {props.gateResults !== undefined ? (
        <p className="cm-ver-note" role="status">
          {t2Allowed
            ? 'Agent browser control (T2): enabled by the seven-gate checklist.'
            : `Agent browser control (T2): ${gateSummary(props.gateResults)}`}
        </p>
      ) : null}
    </div>
  );
}
