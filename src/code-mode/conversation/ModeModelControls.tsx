// Composer-adjacent mode/model/permission controls (C-35/C-50;
// shell slot S-11, ownership G-64: shell renders the slot,
// conversation renders these controls + lock reasons, session owns
// state). Lock reasons are visible text; busy-switch attempts
// refuse with spoken text, never a silent disable. Picker
// signalling: capability facts per model, unavailable = disabled
// WITH reason and fallback named, current choice marked, effort
// levels only when supported (advanced behind a "More reasoning…"
// second step with a usage warning; unsupported effort is reported,
// never silently clamped), switches validated against the live
// catalogue by the host seam, and every successful switch announces
// its lifetime. Locked controls stay clickable (aria-disabled) so
// an attempt can speak its reason.

import { useState } from 'react';
import type { CodingModel } from '../bridge/shapes/catalog.ts';
import type { AgentMode, Permissions } from '../bridge/shapes/run.ts';
import { describeModelAvailability } from '../session/catalog/resolveModel.ts';
import { formatTokenCount } from './contextUsage.ts';

export interface ModeOption { id: AgentMode; label: string }

export const DEFAULT_MODE_OPTIONS: ModeOption[] = [
  { id: 'ask', label: 'Ask' },
  { id: 'plan', label: 'Plan' },
  { id: 'build', label: 'Build' },
];

export interface ModeModelControlsProps {
  models: readonly CodingModel[];
  selectedModelId?: string | null;
  effectiveModelId?: string | null;
  fallbackModelLabel?: string;
  onSelectModel?(id: string): string | void | Promise<string | void>;
  mode?: AgentMode;
  modeOptions?: readonly ModeOption[];
  onSelectMode?(mode: AgentMode): void;
  permissions?: Permissions;
  onPermissionsChange?(p: Permissions): void;
  /** Host computes the per-model prompt-size verdict for the draft. */
  promptBytesVerdict?(model: CodingModel): string | undefined;
  busy?: boolean;
  approvalPending?: boolean;
  folderReady?: boolean;
  selectedReasoningLevel?: string;
  onReasoningLevelChange?(level: string): void;
  modelLifetimeLabel?: string;
  modeLifetimeLabel?: string;
}

function capabilityFacts(model: CodingModel): string[] {
  const facts: string[] = [describeModelAvailability(model).toolsLabel];
  if (model.contextWindow !== undefined) {
    facts.push(`context ${formatTokenCount(model.contextWindow)}`);
  }
  if (model.codingInputTokens !== undefined) {
    facts.push(`input ${formatTokenCount(model.codingInputTokens)}`);
  }
  facts.push(model.inputModalities === undefined
    ? 'media support unknown'
    : model.inputModalities.length === 0
      ? 'text only'
      : `media: ${model.inputModalities.join(', ')}`);
  if (model.providerLabel !== undefined) facts.push(model.providerLabel);
  else if (model.provider !== undefined) facts.push(model.provider);
  return facts;
}

export function ModeModelControls(props: ModeModelControlsProps) {
  const [moreReasoning, setMoreReasoning] = useState(false);
  const [notice, setNotice] = useState('');
  const [modelOpen, setModelOpen] = useState(false);
  const busy = props.busy === true;
  const locked = busy || props.approvalPending === true || props.folderReady === false;
  const lockReason = props.folderReady === false
    ? 'Controls are locked until a folder is open.'
    : props.approvalPending === true
      ? 'Controls are locked while an approval is pending.'
      : busy
        ? 'Mode and model are frozen for the running turn; queued follow-ups keep the mode captured when queued.'
        : '';
  const refuse = (): void => {
    if (locked) setNotice(lockReason);
  };
  const selectedModel = props.models.find((m) => m.id === props.selectedModelId);
  const levels = selectedModel?.reasoningLevels ?? [];
  const basicLevels = levels.slice(0, 2);
  const advancedLevels = levels.slice(2);
  const selectedLevelUnsupported = props.selectedReasoningLevel !== undefined &&
    props.selectedReasoningLevel !== '' && levels.length > 0 &&
    !levels.includes(props.selectedReasoningLevel);
  const pickModel = async (model: CodingModel): Promise<void> => {
    if (locked) { refuse(); return; }
    if (model.unavailableReason !== undefined) return; // disabled-with-reason row
    const result = await props.onSelectModel?.(model.id);
    if (typeof result === 'string' && result !== '') {
      setNotice(`${result} Available: ${props.models
        .filter((m) => m.unavailableReason === undefined)
        .map((m) => m.label ?? m.id).join(', ')}.`);
      return;
    }
    setNotice(props.modelLifetimeLabel ?? 'Accepted for future turns.');
    setModelOpen(false);
  };
  return (
    <span className="cm-conv-switcher" data-switcher-slot="s-11">
      <span className="cm-conv-switcher-row" role="group" aria-label="Mode">
        {(props.modeOptions ?? DEFAULT_MODE_OPTIONS).map((option) => (
          <button key={option.id} type="button"
            className={`cm-conv-mini${props.mode === option.id ? ' cm-conv-selected' : ''}`}
            aria-pressed={props.mode === option.id}
            aria-disabled={locked || undefined}
            onClick={() => {
              if (locked) { refuse(); return; }
              props.onSelectMode?.(option.id);
              setNotice(props.modeLifetimeLabel ?? 'Accepted for future turns.');
            }}>
            {option.label}
            {props.mode === option.id ? <span className="cm-conv-sr-only"> (current)</span> : null}
          </button>
        ))}
      </span>
      {props.permissions !== undefined && props.onPermissionsChange !== undefined ? (
        <span className="cm-conv-switcher-row">
          <label>
            <input type="checkbox" checked={props.permissions.stageEdits}
              aria-disabled={locked || undefined}
              onClick={(e) => { if (locked) { e.preventDefault(); refuse(); } }}
              onChange={(e) => props.onPermissionsChange?.({
                ...props.permissions!, stageEdits: e.target.checked,
              })} />
            Stage edits
          </label>
          <label>
            <input type="checkbox" checked={props.permissions.runChecks}
              aria-disabled={locked || undefined}
              onClick={(e) => { if (locked) { e.preventDefault(); refuse(); } }}
              onChange={(e) => props.onPermissionsChange?.({
                ...props.permissions!, runChecks: e.target.checked,
              })} />
            Run checks
          </label>
        </span>
      ) : null}
      <span className="cm-conv-switcher-row">
        <button type="button" className="cm-conv-mini"
          aria-expanded={modelOpen} aria-haspopup="listbox"
          aria-disabled={locked || undefined}
          onClick={() => { if (locked) { refuse(); return; } setModelOpen((v) => !v); }}>
          Model: {selectedModel?.label ?? selectedModel?.id ??
            props.effectiveModelId ?? 'none selected'}
        </button>
        <button type="button" className="cm-conv-mini"
          onClick={() => setModelOpen((v) => !v)}>
          Choose model
        </button>
      </span>
      {modelOpen ? (
        <span className="cm-conv-model-list" role="listbox" aria-label="Models">
          {props.models.map((model) => {
            const unavailable = model.unavailableReason !== undefined;
            const isCurrent = model.id === props.selectedModelId ||
              (props.selectedModelId === undefined && model.id === props.effectiveModelId);
            const verdict = props.promptBytesVerdict?.(model);
            return (
              <span key={model.id} className="cm-conv-model-row">
                <button type="button" role="option" aria-selected={isCurrent}
                  aria-current={isCurrent || undefined}
                  disabled={unavailable}
                  className={`cm-conv-model-item${isCurrent ? ' cm-conv-selected' : ''}`}
                  onClick={() => void pickModel(model)}>
                  <strong>{model.label ?? model.id}</strong>
                  {isCurrent ? <span className="cm-conv-current-tag">Current</span> : null}
                  <span className="cm-conv-model-facts">
                    {capabilityFacts(model).join(' · ')}
                  </span>
                  {model.description !== undefined && model.description !== '' ? (
                    <span className="cm-conv-model-facts">{model.description}</span>
                  ) : null}
                  {verdict !== undefined ? (
                    <span className="cm-conv-note" role="status">{verdict}</span>
                  ) : null}
                </button>
                {unavailable ? (
                  <span className="cm-conv-note">
                    Unavailable: {model.unavailableReason}
                    {props.fallbackModelLabel !== undefined
                      ? ` Fallback: ${props.fallbackModelLabel}.` : null}
                  </span>
                ) : null}
              </span>
            );
          })}
          {props.models.length === 0 ? (
            <span className="cm-conv-note">No models in the catalogue yet — refresh the model list.</span>
          ) : null}
        </span>
      ) : null}
      {levels.length > 0 ? (
        <span className="cm-conv-switcher-row">
          <span className="cm-conv-note">Reasoning:</span>
          {basicLevels.map((level) => (
            <button key={level} type="button"
              className={`cm-conv-mini${props.selectedReasoningLevel === level ? ' cm-conv-selected' : ''}`}
              aria-pressed={props.selectedReasoningLevel === level}
              aria-disabled={locked || undefined}
              onClick={() => {
                if (locked) { refuse(); return; }
                props.onReasoningLevelChange?.(level);
              }}>
              {level}
            </button>
          ))}
          {advancedLevels.length > 0 ? (
            moreReasoning ? (
              <>
                {advancedLevels.map((level) => (
                  <button key={level} type="button"
                    className={`cm-conv-mini${props.selectedReasoningLevel === level ? ' cm-conv-selected' : ''}`}
                    aria-pressed={props.selectedReasoningLevel === level}
                    aria-disabled={locked || undefined}
                    onClick={() => {
                      if (locked) { refuse(); return; }
                      props.onReasoningLevelChange?.(level);
                    }}>
                    {level}
                  </button>
                ))}
                <button type="button" className="cm-conv-mini"
                  onClick={() => setMoreReasoning(false)}>Less reasoning</button>
              </>
            ) : (
              <button type="button" className="cm-conv-mini"
                onClick={() => setMoreReasoning(true)}>
                More reasoning…
              </button>
            )
          ) : null}
          {advancedLevels.length > 0 && moreReasoning ? (
            <span className="cm-conv-note" role="status">
              Higher reasoning levels use more of your usage.
            </span>
          ) : null}
          {selectedLevelUnsupported ? (
            <span className="cm-conv-note" role="alert">
              “{props.selectedReasoningLevel}” is not supported by this model —
              choose a level above. It was not changed silently.
            </span>
          ) : null}
        </span>
      ) : null}
      {locked ? <span className="cm-conv-note">{lockReason}</span> : null}
      {notice !== '' ? <span role="status" className="cm-conv-note">{notice}</span> : null}
    </span>
  );
}
