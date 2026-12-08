import type { FormEvent, RefObject } from 'react';
import { Check, ChevronDown, Eye, Plus, Ruler, Send } from 'lucide-react';
import {
  DEVICE_DIMENSIONS, DEVICE_LABEL, FIT_OPTIONS,
  type AnnotateBlock, type FitMode,
} from './browserModel.ts';

const SKELETON_LINES: Record<AnnotateBlock['kind'], string[]> = {
  search: [],
  bar: ['brw-skel--w40', 'brw-skel--w55', 'brw-skel--w40'],
  result: ['brw-skel--w40', 'brw-skel--w85', 'brw-skel--w100', 'brw-skel--w55'],
  results: ['brw-skel--w55', 'brw-skel--w100', 'brw-skel--w85', 'brw-skel--w100', 'brw-skel--w70'],
  video: ['brw-skel--w85', 'brw-skel--w70', 'brw-skel--w40'],
};

/* Grey skeleton bars per block (no faked page content). */
export function BlockSkeleton({ kind }: { kind: AnnotateBlock['kind'] }) {
  const lines = (cls: string[]) =>
    cls.map((c, i) => <span key={`${c}-${i}`} className={`brw-skel ${c}`} />);
  if (kind === 'search') return <span className="brw-skel brw-skel--search brw-skel--w100" />;
  if (kind === 'video') {
    return (
      <div className="brw-skel-row">
        <span className="brw-skel brw-skel--thumb" />
        <div className="brw-skel-grow">{lines(SKELETON_LINES.video)}</div>
      </div>
    );
  }
  if (kind === 'bar') return <div className="brw-skel-row">{lines(SKELETON_LINES.bar)}</div>;
  return <>{lines(SKELETON_LINES[kind])}</>;
}

/**
 * Describe-the-change prompt chip (screenshots 02_07_34+): element tag,
 * text input, Batch edits toggle, and the round add button.
 */
export function AnnotatePrompt({
  tag, text, onText, batchOn, onToggleBatch, onSubmit,
}: {
  tag: string;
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
      className="brw-prompt-chip"
      onClick={(e) => e.stopPropagation()}
      onSubmit={submit}
    >
      <span className="brw-prompt-main">
        <span className="brw-prompt-tag">{tag}</span>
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
