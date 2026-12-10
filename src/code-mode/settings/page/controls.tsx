import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { stepValue } from './controlsLogic.ts';
import './settingsPage.css';

/** Blue pill switch used across every settings card (role="switch"). */
export function Toggle({
  checked, onChange, label,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`cm-set-toggle${checked ? ' is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="cm-set-toggle-knob" aria-hidden="true" />
    </button>
  );
}

/** Label + description column of a settings row. */
export function SettingText({
  label, desc, labelSuffix,
}: {
  label: string;
  desc?: string;
  /** Inline adornment after the label text (e.g. the ⓘ help hint). */
  labelSuffix?: ReactNode;
}) {
  return (
    <span className="cm-set-text">
      <span className="cm-set-label">
        {label}
        {labelSuffix}
      </span>
      {desc ? <span className="cm-set-desc">{desc}</span> : null}
    </span>
  );
}

/** One settings row: text left, control right, hairline-separated. */
export function SettingRow({ children }: { children: ReactNode }) {
  return <div className="cm-set-row">{children}</div>;
}

/** Group card (light-grey rounded surface holding setting rows). */
export function GroupCard({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="cm-set-group">
      {label ? <p className="cm-set-group-label">{label}</p> : null}
      <div className="cm-set-card">{children}</div>
    </div>
  );
}

/** Pill dropdown matching the screenshot selects (Default, System, ...). */
export function SettingsSelect({
  label, options, value, onChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange(value: string): void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="cm-set-select-wrap">
      {open ? (
        <button
          type="button"
          className="cm-set-menu-backdrop"
          aria-label={`Close ${label} menu`}
          onClick={() => setOpen(false)}
        />
      ) : null}
      <button
        type="button"
        className="cm-set-select"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{value}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open ? (
        <span className="cm-set-menu" role="listbox" aria-label={label}>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={option === value}
              className={`cm-set-menu-item${option === value ? ' is-selected' : ''}`}
              onClick={() => { onChange(option); setOpen(false); }}
            >
              <span>{option}</span>
              {option === value ? <Check size={13} aria-hidden="true" /> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

/** − value + stepper pill (Zoom, font size, worktree limits...). */
export function Stepper({
  label, value, min, max, step = 1, suffix = '', onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange(value: number): void;
}) {
  return (
    <span className="cm-set-stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="cm-set-step-btn"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(stepValue(value, -1, min, max, step))}
      >
        <Minus size={13} aria-hidden="true" />
      </button>
      <span className="cm-set-step-value">{value}{suffix}</span>
      <button
        type="button"
        className="cm-set-step-btn"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(stepValue(value, 1, min, max, step))}
      >
        <Plus size={13} aria-hidden="true" />
      </button>
    </span>
  );
}

/** Slider row with optional end labels and a live centre value. */
export function SliderRow({
  label, desc, min, max, step = 1, value, onChange,
  startLabel, centreLabel, endLabel, endValueLabel, swatch,
}: {
  label: string;
  desc?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange(value: number): void;
  startLabel?: string;
  centreLabel?: string;
  endLabel?: string;
  /** Value read-out shown inline at the right of the track (Intensity %). */
  endValueLabel?: string;
  /** Colour swatch circle shown after the track (Hue picker). */
  swatch?: string;
}) {
  return (
    <SettingRow>
      <SettingText label={label} desc={desc} />
      <span className="cm-set-slider-wrap">
        <span className="cm-set-slider-top">
          <input
            type="range"
            className="cm-set-slider"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          {swatch ? (
            <span className="cm-set-hue-swatch" style={{ background: swatch }} aria-hidden="true" />
          ) : null}
          {endValueLabel ? (
            <span className="cm-set-slider-value">{endValueLabel}</span>
          ) : null}
        </span>
        {(startLabel || centreLabel || endLabel) ? (
          <span className="cm-set-slider-labels">
            <span>{startLabel ?? ''}</span>
            <span>{centreLabel ?? ''}</span>
            <span>{endLabel ?? ''}</span>
          </span>
        ) : null}
      </span>
    </SettingRow>
  );
}
