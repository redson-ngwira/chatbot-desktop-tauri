import type { FormEvent, MouseEvent, RefObject } from 'react';
import { Check, ChevronDown, Eye, MousePointer2, Plus, Ruler, Send } from 'lucide-react';
import {
  DEVICE_DIMENSIONS, DEVICE_LABEL, FIT_OPTIONS,
  pointLabel,
  type BrowserAnnotation, type FitMode,
} from './browserModel.ts';

/**
 * Describe-the-change prompt chip (screenshots 02_07_34+): element tag,
 * text input, Batch edits toggle, and the round add button.
 */
export function AnnotatePrompt({
  tag, tagTitle, text, onText, batchOn, onToggleBatch, onSubmit,
}: {
  tag: string;
  /** Honest tooltip for the tag chip (picked identity or point fallback note). */
  tagTitle?: string;
  text: string;
  onText(text: string): void;
  batchOn: boolean;
  onToggleBatch(): void;
  onSubmit(): void;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form
      className="brw-prompt-chip brw-prompt-chip--static"
      onClick={(e) => e.stopPropagation()}
      onSubmit={submit}
    >
      <span className="brw-prompt-main">
        <span className="brw-prompt-tag" title={tagTitle}>{tag}</span>
        <input
          className="brw-prompt-input"
          value={text}
          autoFocus
          onChange={(e) => onText(e.target.value)}
          placeholder="Describe the change"
          aria-label="Describe the change"
        />
        <button
          type="submit"
          className="brw-prompt-send"
          aria-label="Add annotation"
          title="Add annotation"
        >
          <Send aria-hidden />
        </button>
      </span>
      <span className="brw-prompt-batchrow">
        <span>Batch edits</span>
        <button
          type="button"
          role="switch"
          aria-checked={batchOn}
          aria-label="Batch edits"
          className={`brw-batch-toggle${batchOn ? ' is-on' : ''}`}
          onClick={onToggleBatch}
        >
          <span className="brw-batch-knob" aria-hidden="true" />
        </button>
        <button
          type="submit"
          className="brw-prompt-add"
          aria-label="Add annotation"
          title="Add annotation"
        >
          <Plus aria-hidden />
        </button>
      </span>
    </form>
  );
}

export interface AnnotatePoint { xPct: number; yPct: number }
export interface AnnotateShot { dataUrl?: string; text: string; error?: boolean }

/**
 * Screenshot-based annotate surface. A native child webview eats
 * pointer events, so annotate cannot overlay-pick the live page;
 * instead the pane captures a real page screenshot (headless
 * capture path), displays it, records the clicked point (% of image)
 * as the annotation anchor, and the pane resolves the real element
 * at that point via agent_browser_pick. No skeleton fixtures.
 */
export interface PickBoxPercents { xPct: number; yPct: number; widthPct: number; heightPct: number }

export function AnnotateStage({
  shot, capturing, point, onPick, onCapture,
  promptText, onPromptText, batchOn, onToggleBatch, onSubmit,
  annotations, draftTag = 'point', draftTitle, selectedLabel, picking = false, pickBox = null,
}: {
  shot: AnnotateShot | null;
  capturing: boolean;
  point: AnnotatePoint | null;
  onPick(point: AnnotatePoint | null): void;
  onCapture(): void;
  promptText: string;
  onPromptText(text: string): void;
  batchOn: boolean;
  onToggleBatch(): void;
  onSubmit(): void;
  annotations: BrowserAnnotation[];
  /** Selector chip for the draft prompt (`div#rso`); 'point' until a pick resolves. */
  draftTag?: string;
  /** Tooltip for the draft chip (picked identity or honest fallback note). */
  draftTitle?: string;
  /** Draft label for the hint line (selector chip, else point label). */
  selectedLabel?: string;
  picking?: boolean;
  /** Picked element outline box, as percents of the screenshot. */
  pickBox?: PickBoxPercents | null;
}) {
  const pick = (e: MouseEvent<HTMLImageElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    onPick({
      xPct: ((e.clientX - rect.left) / rect.width) * 100,
      yPct: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };
  return (
    <div className="brw-stage brw-annotate-stage">
      {shot?.dataUrl ? (
        <>
          <div className="brw-annotate-shot-wrap">
            <img
              className="brw-annotate-shot"
              alt="Captured page screenshot — click a point to annotate"
              src={shot.dataUrl}
              onClick={pick}
            />
            {annotations.map((note, i) => note.xPct != null && note.yPct != null ? (
              <span
                key={`marker-${i}`}
                className="brw-annotate-marker is-done"
                style={{ left: `${note.xPct}%`, top: `${note.yPct}%` }}
                aria-hidden
              >{i + 1}</span>
            ) : null)}
            {pickBox ? (
              <span
                className="brw-pick-box"
                style={{
                  left: `${pickBox.xPct}%`, top: `${pickBox.yPct}%`,
                  width: `${pickBox.widthPct}%`, height: `${pickBox.heightPct}%`,
                }}
                aria-hidden
              ><span className="brw-pick-box-tag">{draftTag}</span></span>
            ) : null}
            {point ? (
              <span
                className="brw-annotate-marker"
                style={{ left: `${point.xPct}%`, top: `${point.yPct}%` }}
                aria-hidden
              >{annotations.length + 1}</span>
            ) : null}
          </div>
          <p className="brw-annotate-hint">
            {picking
              ? 'Identifying element…'
              : point
                ? `Selected ${selectedLabel ?? pointLabel(point.xPct, point.yPct)} — describe the change.`
                : 'Click a point on the screenshot to annotate it.'}
          </p>
          {point ? (
            <AnnotatePrompt
              tag={draftTag}
              tagTitle={draftTitle}
              text={promptText}
              onText={onPromptText}
              batchOn={batchOn}
              onToggleBatch={onToggleBatch}
              onSubmit={onSubmit}
            />
          ) : null}
        </>
      ) : (
        <div className="brw-annotate-empty">
          <p role={shot?.error ? 'alert' : undefined}>
            {capturing
              ? 'Capturing page screenshot…'
              : (shot?.text ?? 'Annotate uses a captured screenshot of the real page.')}
          </p>
          <button type="button" onClick={onCapture} disabled={capturing}>
            {capturing ? 'Capturing…' : 'Capture screenshot'}
          </button>
        </div>
      )}
      {annotations.length > 0 ? (
        <div className="brw-annotations" aria-label="Annotations">
          {annotations.map((note, i) => (
            <span key={`${note.label}-${i}`} className="brw-annotation-chip">
              <MousePointer2 aria-hidden /> <strong>{i + 1}. {note.label}</strong> {note.text}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface DeviceBarProps {
  fitMode: FitMode;
  onFitMode(mode: FitMode): void;
  xray: boolean;
  onXray(): void;
  rulers: boolean;
  onRulers(): void;
  openMenu: 'device' | 'fit' | null;
  onToggleMenu(menu: 'device' | 'fit'): void;
  onCloseMenus(): void;
  deviceRef: RefObject<HTMLDivElement | null>;
  fitRef: RefObject<HTMLDivElement | null>;
}

/** Responsive device bar (screenshots 01_19_37+): device, dims, Fit, X-ray/Rulers. */
export function DeviceBar({
  fitMode, onFitMode, xray, onXray, rulers, onRulers,
  openMenu, onToggleMenu, onCloseMenus, deviceRef, fitRef,
}: DeviceBarProps) {
  return (
    <div className="brw-device-bar">
      <div className="brw-menu-wrap" ref={deviceRef}>
        <button type="button" className="brw-device-btn" aria-haspopup="menu"
          aria-expanded={openMenu === 'device'} onClick={() => onToggleMenu('device')}>
          {DEVICE_LABEL} <ChevronDown aria-hidden />
        </button>
        {openMenu === 'device' && (
          <div className="brw-menu brw-menu--left" role="menu" aria-label="Device">
            <button type="button" role="menuitem" className="brw-menu-item"
              onClick={onCloseMenus}>
              {DEVICE_LABEL} <Check aria-hidden className="brw-menu-check" /></button>
          </div>
        )}
      </div>
      <span className="brw-device-dims">{DEVICE_DIMENSIONS}</span>
      <span className="brw-device-sep" aria-hidden />
      <div className="brw-menu-wrap" ref={fitRef}>
        <button type="button" className="brw-device-btn" aria-haspopup="menu"
          aria-expanded={openMenu === 'fit'} onClick={() => onToggleMenu('fit')}>
          {fitMode} <ChevronDown aria-hidden />
        </button>
        {openMenu === 'fit' && (
          <div className="brw-menu brw-menu--left" role="menu" aria-label="Fit">
            {FIT_OPTIONS.map((option) => (
              <button key={option} type="button" role="menuitem" className="brw-menu-item"
                onClick={() => { onFitMode(option); onCloseMenus(); }}>
                {option}
                {fitMode === option && <Check aria-hidden className="brw-menu-check" />}
              </button>
            ))}
          </div>
        )}
      </div>
      <span className="brw-device-spacer" />
      <button type="button" className={`brw-pill-toggle${xray ? ' is-on' : ''}`}
        aria-pressed={xray} onClick={onXray}>
        <Eye aria-hidden /> X-ray
      </button>
      <button type="button" className={`brw-pill-toggle${rulers ? ' is-on' : ''}`}
        aria-pressed={rulers} onClick={onRulers}>
        <Ruler aria-hidden /> Rulers
      </button>
    </div>
  );
}
