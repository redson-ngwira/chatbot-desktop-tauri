// Resident composer (C-09…C-12, C-16…C-20, C-33, C-38…C-45,
// C-54a; PLAN F6-T3/F6-T6). One textarea across hero/inert/
// blocked/ready/busy/settling/retrying postures (C-39). Outcomes
// come from SubmitPlanner via useComposeInteraction (send/queue/
// steer/interrupt-send two-step; IME guards; picker precedence;
// Ctrl+R search; detached-echo retention). Draft survival storage
// is session-owned (C-42): hosts persist via onDraftChange
// (draftAdapter) and re-seed `value`. Modality verdicts are
// session-owned (6a modalityGate): `modalityBlock` is rendered
// text only. Split for budget: interaction in
// useComposeInteraction.ts, trays/footer in ComposerParts.tsx.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useSurfaceStack } from '../shell/SurfaceStack.tsx';
import {
  composerSeat, deriveComposerPosture, submitHint,
  type PostureInput,
} from './SubmitPlanner.ts';
import { applyPaste, type PasteFileLike } from './PasteIntake.ts';
import { previewOf } from './historySearch.ts';
import { MentionPicker, type MentionItem } from './MentionPicker.tsx';
import { PendingTray } from './PendingTray.tsx';
import { HistorySearch } from './HistorySearch.tsx';
import {
  AttachmentTray, BusyConfirmRow, ComposerFooter,
  type TrayAttachment,
} from './ComposerParts.tsx';
import {
  useComposeInteraction, type ComposeHandler, type ComposeSubmitPayload,
} from './useComposeInteraction.ts';
import { SlashMenu } from './SlashMenu.tsx'; import { DictationStrip } from './DictationStrip.tsx'; import { QueueTray } from './QueueTray.tsx';
import { useGhostSuggestion } from './useGhostSuggestion.ts'; import { useSlashMenu } from './useSlashMenu.ts';
import { queueItemsFromProducer, type QueuedPromptItem } from './queueModel.ts'; import type { GhostSuggestionSeam } from './ghostModel.ts';
import type { SlashCommand, SlashCommandSeam } from './SlashMenuModel.ts'; import { appendAtCaret, type EditorSeam, type SpeechSeam } from './DictationStripModel.ts';
import { pooledEntriesFromSeam, pooledLabelsForMatches, HISTORY_SCOPE_LABELS, type HistoryScope, type PooledPromptEntry } from './historyScope.ts';
import './conversation.css';
import './composer.css';

export type { TrayAttachment } from './ComposerParts.tsx';
export type { ComposeSubmitPayload } from './useComposeInteraction.ts';
export type ComposeSubmitResult = { ok: boolean; errorMessage?: string } | void;

export interface ComposeBoxProps {
  value?: string;
  onChange?(v: string): void;
  onSend?: ComposeHandler;
  onQueue?: ComposeHandler;
  onSteer?: ComposeHandler;
  onStop?(): void;
  /** Two-step host seam (stop, then send once settled); see SubmitPlanner. */
  onInterruptSend?(p: ComposeSubmitPayload): void;
  busy?: boolean;
  hasFolder?: boolean;
  hasCatalogModel?: boolean;
  settling?: boolean;
  blankProven?: boolean;
  retrying?: PostureInput['retrying'];
  approvalPending?: boolean;
  attachments?: TrayAttachment[];
  onAttachmentsChange?(a: TrayAttachment[]): void;
  onRemoveAttachment?(id: string): void;
  modalityBlock?: string | null;
  intakeInFlight?: boolean;
  onPasteFiles?(files: PasteFileLike[]): void;
  onOpenFolder?(): void;
  onRefreshModels?(): void;
  mentionItems?: readonly MentionItem[];
  onMentionQuery?(q: string): MentionItem[] | Promise<MentionItem[]>;
  promptHistory?: readonly string[]; pooledHistory?: readonly PooledPromptEntry[] | { entries: readonly PooledPromptEntry[] }; currentTaskId?: string; historyScope?: HistoryScope; onHistoryScopeChange?(s: HistoryScope): void;
  queued?: { text: string; deliveryPhase?: string } | null; queuedPrompts?: readonly QueuedPromptItem[] | null; onQueuedPromptsChange?(items: QueuedPromptItem[]): void;
  queuedGesture?: 'queue' | 'steer';
  onQueuedEditBack?(): void;
  onQueuedRemove?(): void;
  onQueuedReplace?(text: string): void;
  isBlank?: boolean;
  heroTitle?: string;
  modelControls?: ReactNode;
  contextUsage?: ReactNode;
  onDraftChange?(draft: { text: string; attachments: TrayAttachment[] }): void; slashCommands?: SlashCommandSeam; onSlashCommand?(cmd: SlashCommand): void; ghostSuggestion?: GhostSuggestionSeam; speechSeam?: SpeechSeam | null; editorSeam?: EditorSeam | null; dictationStrip?: boolean;
  textareaId?: string;
}

function useOptionalStack() {
  try { return useSurfaceStack(); } catch { return null; }
}

export function ComposeBox(props: ComposeBoxProps) {
  const stack = useOptionalStack();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const compositionEndedAt = useRef<number | null>(null);
  const [internalDraft, setInternalDraft] = useState('');
  const [internalAttachments, setInternalAttachments] = useState<TrayAttachment[]>([]);
  const [caret, setCaret] = useState(0);
  const [notice, setNotice] = useState('');

  const draft = props.value ?? internalDraft;
  const attachments = props.attachments ?? internalAttachments;
  const busy = props.busy === true;
  const posture = deriveComposerPosture({
    hasFolder: props.hasFolder ?? true,
    hasCatalogModel: props.hasCatalogModel ?? true,
    busy, settling: props.settling === true,
    blankProven: props.blankProven === true,
    retrying: props.retrying ?? null,
  });
  const actionable = draft.trim() !== '' || attachments.length > 0;
  const seat = composerSeat({ busy, actionable });
  const queueItems = props.queuedPrompts !== undefined && props.queuedPrompts !== null ? queueItemsFromProducer({ queuedPrompts: props.queuedPrompts, queuedPrompt: props.queued ?? undefined }) : null;
  const pooledEntries = props.pooledHistory === undefined ? undefined : pooledEntriesFromSeam(props.pooledHistory);

  useEffect(() => {
    stack?.pushSurface({ id: 'conversation-composer', kind: 'composer' });
    return () => stack?.closeSurface('conversation-composer');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusCaret = (pos?: number): void => {
    const el = textareaRef.current;
    const target = pos ?? el?.selectionEnd ?? draft.length;
    const apply = (): void => {
      el?.focus({ preventScroll: true });
      try { el?.setSelectionRange(target, target); } catch { /* replaced node */ }
      setCaret(target);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(apply);
    else apply();
  };
  const updateDraft = (v: string): void => {
    if (props.value === undefined) setInternalDraft(v);
    props.onChange?.(v);
    props.onDraftChange?.({ text: v, attachments });
  };
  const updateAttachments = (a: TrayAttachment[]): void => {
    if (props.attachments === undefined) setInternalAttachments(a);
    props.onAttachmentsChange?.(a);
    props.onDraftChange?.({ text: draft, attachments: a });
  };

  const ix = useComposeInteraction({
    draft, caret, attachments, busy, posture: posture.posture,
    approvalPending: props.approvalPending === true,
    intakeInFlight: props.intakeInFlight === true,
    stack, textareaRef, compositionEndedAt,
    promptHistory: props.promptHistory, pooledHistory: pooledEntries, currentTaskId: props.currentTaskId, historyScope: props.historyScope, onHistoryScopeChange: props.onHistoryScopeChange,
    mentionItems: props.mentionItems,
    onMentionQuery: props.onMentionQuery,
    queued: queueItems !== null ? null : (props.queued ?? null),
    onSend: props.onSend, onQueue: props.onQueue, onSteer: props.onSteer,
    onInterruptSend: props.onInterruptSend,
    onQueuedReplace: props.onQueuedReplace,
    updateDraft, updateAttachments, focusCaret, setNotice,
  });
  const ghost = useGhostSuggestion(props.ghostSuggestion, { draft, onAccept: (t) => { updateDraft(t); focusCaret(t.length); } });
  const slash = useSlashMenu({ draft, caret, commands: props.slashCommands, onInsert: (text, pos) => { updateDraft(text); focusCaret(pos); }, onDispatchNoArg: (cmd) => { const text = `/${cmd.name}`; if (props.onSlashCommand) { props.onSlashCommand(cmd); updateDraft(''); } else { updateDraft(text); ix.submitText(text); } } });

  const stop = (): void => {
    props.onStop?.();
    setNotice(props.queued != null
      ? 'Stop requested. The queued follow-up stays parked — it will send when you continue.'
      : 'Stop requested.');
  };

  const shownValue = ix.search.open ? (previewOf(ix.search) ?? draft) : draft;
  const primaryDisabled = ix.submitting ||
    (seat.primary === 'send' && posture.sendDisabledReason !== null) ||
    posture.posture === 'settling';

  return (
    <div className={`cm-conv-composer${props.isBlank === true ? ' cm-conv-hero' : ''}`}
      data-posture={posture.posture}>
      {props.isBlank === true ? (
        <div className="cm-conv-hero-head">
          <span className="cm-conv-hero-mark" aria-hidden="true"><Sparkles size={22} /></span>
          <h2 className="cm-conv-hero-title">{props.heroTitle ?? 'Start a task'}</h2>
          <p className="cm-conv-hero-sub">Describe your task — the agent works in your project files.</p>
        </div>
      ) : null}
      {posture.posture === 'retrying' && posture.retryLabel !== undefined ? (
        <p className="cm-conv-composer-retry" role="status">{posture.retryLabel}</p>
      ) : null}
      {queueItems !== null ? (
        <QueueTray items={queueItems} busy={busy} onChange={props.onQueuedPromptsChange} onEditBack={(item) => { updateDraft(item.text); focusCaret(item.text.length); }} />
      ) : props.queued != null ? (
        <PendingTray queued={props.queued} busy={busy}
          gesture={props.queuedGesture}
          onEditBack={() => {
            updateDraft(props.queued?.text ?? '');
            props.onQueuedEditBack?.();
            focusCaret((props.queued?.text ?? '').length);
          }}
          {...(props.onQueuedRemove !== undefined
            ? { onRemove: () => props.onQueuedRemove?.() } : {})} />
      ) : null}
      {ix.confirmBusy !== null ? (
        <BusyConfirmRow onReplace={() => ix.replaceConfirmed()}
          onDismiss={() => ix.dismissConfirm()} />
      ) : null}
      <AttachmentTray attachments={attachments}
        onRemove={(id) => {
          if (props.onRemoveAttachment !== undefined) props.onRemoveAttachment(id);
          else updateAttachments(attachments.filter((x) => x.id !== id));
        }} />
      {props.modalityBlock != null && props.modalityBlock !== '' ? (
        <p className="cm-conv-modality" role="alert">{props.modalityBlock}</p>
      ) : null}
      {props.intakeInFlight === true ? (
        <p className="cm-conv-note" role="status">
          Loading attachments — sending waits until they finish.
        </p>
      ) : null}
      <HistorySearch state={ix.search}
        onQueryChange={ix.onSearchQuery} onMove={ix.onSearchMove}
        onSelectIndex={ix.onSearchSelect} onAccept={ix.searchAccept}
        onCancel={ix.searchCancel} />
      {ix.search.open && pooledEntries !== undefined ? (
        <span className="cm-conv-history-scope" role="group" aria-label="History search scope">
          {(['this-task', 'all-tasks'] as HistoryScope[]).map((s) => (<button key={s} type="button" className={`cm-conv-mini${ix.historyScope === s ? ' cm-conv-selected' : ''}`} aria-pressed={ix.historyScope === s} onClick={() => ix.onHistoryScopeChange(s)}>{HISTORY_SCOPE_LABELS[s]}</button>))}
          {ix.historyScope === 'all-tasks' ? pooledLabelsForMatches(pooledEntries ?? [], ix.search.matches).map((m, i) => (<button key={`${i}-${m.text.slice(0, 24)}`} type="button" className={`cm-conv-mini${i === ix.search.index ? ' cm-conv-selected' : ''}`} aria-current={i === ix.search.index || undefined} onClick={() => ix.onSearchSelect(i)}>{m.text.slice(0, 80)}{m.label !== '' ? ` — ${m.label}` : ''}</button>)) : null}
        </span>
      ) : null}
      <div className="cm-conv-compose-wrap">
        {!ix.search.open && slash.phase.phase !== 'closed' ? (<SlashMenu phase={slash.phase} selectedIndex={slash.selectedIndex} onSelect={slash.select} onHover={slash.hover} />) : null}
        {ix.picker !== null ? (
          <MentionPicker items={ix.picker.items} query={ix.pickerQuery}
            conversations={(pooledEntries ?? []).map((e) => ({
              id: `conv-${e.taskId}-${e.turnIndex ?? 0}`,
              label: (e.taskTitle ?? e.text).slice(0, 64),
              detail: e.text.slice(0, 90),
              kind: 'symbol' as const,
            }))}
            selectedIndex={ix.picker.index} onHover={ix.hoverPicker}
            onSelect={ix.selectMention} />
        ) : null}
        <label className="cm-conv-sr-only"
          htmlFor={props.textareaId ?? 'cm-conversation-composer'}>Message</label>
        <textarea id={props.textareaId ?? 'cm-conversation-composer'}
          ref={textareaRef} className="cm-conv-textarea" rows={3}
          value={shownValue} readOnly={ix.search.open}
          hidden={posture.posture === 'settling'}
          placeholder={ix.search.open
            ? 'History preview — Enter accepts it here' : posture.placeholder}
          onChange={(e) => {
            compositionEndedAt.current = null;
            updateDraft(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            ix.evaluateMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onSelect={(e) => {
            setCaret(e.currentTarget.selectionStart ?? caret);
            ix.evaluateMention(draft, e.currentTarget.selectionStart ?? caret);
          }}
          onKeyDown={(e) => { if (!ix.search.open && ghost.handleKey(e)) return; if (!ix.search.open && slash.handleKey(e)) return; ix.handleKeyDown(e); }}
          onPaste={(e) => {
            const el = textareaRef.current;
            const handled = applyPaste({
              clipboard: {
                text: e.clipboardData?.getData('text') ?? '',
                files: [...(e.clipboardData?.files ?? [])].map((f) => ({
                  name: f.name, mime: f.type, sizeBytes: f.size, file: f,
                })),
              },
              busy, draft,
              selectionStart: el?.selectionStart ?? caret,
              selectionEnd: el?.selectionEnd ?? caret,
              applyText: (v, pos) => { updateDraft(v); focusCaret(pos); },
              onFiles: (files) => props.onPasteFiles?.(files),
              onNotice: setNotice, expansions: ix.expansions.current,
            });
            if (handled) e.preventDefault();
          }}
          onCompositionEnd={() => { compositionEndedAt.current = Date.now(); }} />
        {!ix.search.open && ghost.visibleText !== null ? (<><span aria-hidden="true" className="cm-conv-note cm-conv-ghost" style={{ position: 'absolute', left: 9, top: 9, pointerEvents: 'none' }}>{ghost.visibleText}</span><span className="cm-conv-sr-only">Suggested next prompt — press Tab or Right to use it.</span></>) : null}
      {(props.dictationStrip === true || props.speechSeam !== undefined || props.editorSeam !== undefined) ? (<DictationStrip text={draft} speechSeam={props.speechSeam} editorSeam={props.editorSeam} onAppendText={(t) => { const r = appendAtCaret(draft, caret, t); updateDraft(r.text); focusCaret(r.caret); }} onReplaceText={(t) => { updateDraft(t); focusCaret(t.length); }} />) : null}
      {posture.posture === 'settling' ? (
        <p className="cm-conv-note" role="status">Settling your previous session…</p>
      ) : null}
      <ComposerFooter posture={posture} seat={seat} busy={busy}
        actionable={actionable} primaryDisabled={primaryDisabled}
        modelControls={props.modelControls} contextUsage={props.contextUsage}
        onOpenFolder={props.onOpenFolder} onRefreshModels={props.onRefreshModels}
        onStop={stop}
        onPrimary={() => {
          if (seat.primary === 'stop') stop();
          else ix.submitWith('click');
        }}
        {...(props.onInterruptSend !== undefined
          ? { onInterruptSend: () => ix.submitWith('interrupt-send') } : {})}
        hintText={submitHint({
          busy, actionable, posture: posture.posture, text: draft,
        })}
        notice={notice} />
      </div>
    </div>
  );
}
