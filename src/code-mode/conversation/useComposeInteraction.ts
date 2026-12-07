// Composer interaction hook (split from ComposeBox.tsx for the
// file-size budget): `@` picker state/evaluation, Ctrl+R history
// search wiring, ↑/↓ recall, textarea key handling (C-11/C-16/
// C-20/C-41 precedence), and planned-submit execution with
// detached echoes registered before serialising and retired on
// the same rpcId, failed-send draft+attachment restore (C-40).
// Global chord enforcement (binding table, top-surface dispatch)
// is keyboard-focus 15b; this hook is the conversation-side half
// and consumes the F5/15a SurfaceStack provider for surface
// push/close + focus/caret restore.

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SurfaceStackApi } from '../shell/SurfaceStack.tsx';
import {
  DetachedEchoRegistry, guardKey, planSubmit, restoreAfterFailedSend,
  INTERRUPT_SEND_FATE, type ComposerPosture, type SubmitGesture, type SubmitPlan,
} from './SubmitPlanner.ts';
import { expandPastePlaceholders, activeMentionAt, insertMentionAtCaret } from './MentionToken.ts';
import {
  acceptHistorySearch, cancelHistorySearch, filterHistory, freshRecall, idleHistorySearch,
  moveHistorySelection, openHistorySearch, recallNewer, recallOlder,
  setHistoryQuery, shouldRecall, type HistorySearchState, type RecallState,
} from './historySearch.ts';
import { historyForScope, type HistoryScope, type PooledPromptEntry } from './historyScope.ts';
import { filterMentionItems, type MentionItem } from './MentionPicker.tsx';
import type { TrayAttachment } from './ComposerParts.tsx';

export interface ComposeSubmitPayload {
  text: string; attachments: TrayAttachment[]; rpcId: string;
}
export type ComposeHandlerResult = { ok: boolean; errorMessage?: string } | void;
export type ComposeHandler = (
  p: ComposeSubmitPayload,
) => Promise<ComposeHandlerResult> | ComposeHandlerResult;

export interface ComposeInteractionDeps {
  draft: string;
  caret: number;
  attachments: readonly TrayAttachment[];
  busy: boolean;
  posture: ComposerPosture;
  approvalPending?: boolean;
  intakeInFlight?: boolean;
  stack: SurfaceStackApi | null;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  compositionEndedAt: RefObject<number | null>;
  promptHistory?: readonly string[]; pooledHistory?: readonly PooledPromptEntry[]; currentTaskId?: string; historyScope?: HistoryScope; onHistoryScopeChange?(s: HistoryScope): void;
  mentionItems?: readonly MentionItem[];
  onMentionQuery?(q: string): MentionItem[] | Promise<MentionItem[]>;
  queued?: { text: string } | null;
  onSend?: ComposeHandler;
  onQueue?: ComposeHandler;
  onSteer?: ComposeHandler;
  onInterruptSend?(p: ComposeSubmitPayload): void;
  onQueuedReplace?(text: string): void;
  updateDraft(v: string): void;
  updateAttachments(a: TrayAttachment[]): void;
  focusCaret(pos: number): void;
  setNotice(s: string): void;
}

interface PickerState { items: MentionItem[]; index: number; start: number }

function mintRpcId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    `rpc-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
}

export function useComposeInteraction(deps: ComposeInteractionDeps) {
  const { stack, textareaRef, compositionEndedAt } = deps;
  const echoes = useRef(new DetachedEchoRegistry<TrayAttachment>());
  const expansions = useRef(new Map<string, string>());
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [search, setSearch] = useState<HistorySearchState>(idleHistorySearch);
  const [recall, setRecall] = useState<RecallState>(
    () => freshRecall(deps.promptHistory ?? []));
  const [historyScopeState, setHistoryScopeState] = useState<HistoryScope>(deps.historyScope ?? 'this-task'); const histFor = (scope: HistoryScope): string[] => historyForScope({ scope, thisTask: deps.promptHistory ?? [], pooled: deps.pooledHistory ?? [], currentTaskId: deps.currentTaskId });
  const [confirmBusy, setConfirmBusy] = useState<{ text: string; plan: SubmitPlan } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setRecall((r) => ({ ...r, history: [...(deps.promptHistory ?? [])] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps.promptHistory]);
  useEffect(() => { setHistoryScopeState(deps.historyScope ?? 'this-task'); }, [deps.historyScope]);

  const closePicker = (): void => {
    setPicker(null);
    stack?.closeSurface('conversation-mention');
  };

  function evaluateMention(text: string, pos: number): void {
    const active = activeMentionAt(text, pos);
    if (active === null) { closePicker(); return; }
    const apply = (items: readonly MentionItem[]): void => {
      const current = textareaRef.current;
      if (current === null) return;
      const nowActive = activeMentionAt(current.value, current.selectionStart ?? pos);
      if (nowActive === null || nowActive.start !== active.start) return;
      setPicker((prev) => ({
        items: [...items], start: active.start,
        index: prev?.start === active.start ? prev.index : 0,
      }));
      stack?.pushSurface({ id: 'conversation-mention', kind: 'mention' });
    };
    const provided = deps.onMentionQuery?.(active.query);
    if (provided !== undefined &&
      typeof (provided as Promise<MentionItem[]>).then === 'function') {
      void (provided as Promise<MentionItem[]>).then(apply).catch(() => undefined);
    } else {
      apply((provided as MentionItem[] | undefined) ?? (deps.mentionItems ?? []));
    }
  }

  const selectMention = (item: MentionItem): void => {
    const inserted = insertMentionAtCaret(deps.draft, deps.caret, item.label);
    deps.updateDraft(inserted.text);
    closePicker();
    deps.focusCaret(inserted.caret);
  };

  const openSearch = (): void => {
    closePicker();
    setSearch(openHistorySearch(deps.draft, deps.caret, histFor(historyScopeState)));
    stack?.pushSurface({ id: 'conversation-history-search', kind: 'search' });
  };
  const closeSearchRestore = (text: string, caretPos: number): void => {
    stack?.closeSurface('conversation-history-search');
    deps.updateDraft(text);
    deps.focusCaret(caretPos);
  };
  const searchAccept = (): void => {
    const r = acceptHistorySearch(search);
    if (r.text === null) { deps.setNotice('No matching prompt to accept.'); return; }
    setSearch(r.state);
    closeSearchRestore(r.text, r.caret);
  };
  const searchCancel = (): void => {
    const r = cancelHistorySearch(search);
    setSearch(r.state);
    closeSearchRestore(r.text, r.caret);
  };
  const setSearchScope = (scope: HistoryScope): void => { setHistoryScopeState(scope); deps.onHistoryScopeChange?.(scope); setSearch((s) => s.open ? { ...s, history: histFor(scope), matches: filterHistory(histFor(scope), s.query), index: 0 } : s); };

  const execute = async (plan: SubmitPlan, rawText: string): Promise<void> => {
    if (plan.action === 'refuse' || plan.action === 'noop') {
      deps.setNotice(plan.reason ?? ''); return;
    }
    const expanded = expandPastePlaceholders(rawText, expansions.current);
    if (expanded.missing.length > 0) {
      deps.setNotice('A pasted block is missing its text — re-paste it before sending.');
      return;
    }
    const payload: ComposeSubmitPayload = {
      text: expanded.text, attachments: [...deps.attachments], rpcId: mintRpcId(),
    };
    if (plan.action === 'interrupt-send') {
      if (deps.onInterruptSend !== undefined) deps.onInterruptSend(payload);
      else deps.setNotice(INTERRUPT_SEND_FATE);
      return;
    }
    const handler = plan.action === 'send' ? deps.onSend
      : plan.action === 'steer' ? deps.onSteer : deps.onQueue;
    if ((plan.action === 'queue' || plan.action === 'steer') &&
      deps.queued !== null && deps.queued !== undefined) {
      setConfirmBusy({ text: rawText, plan });
      return;
    }
    echoes.current.register(payload.rpcId, { text: rawText, attachments: deps.attachments });
    deps.updateDraft('');
    setSubmitting(true);
    try {
      const result = await handler?.(payload);
      if (result !== undefined && result !== null && result.ok === false) {
        const snap = echoes.current.fail(payload.rpcId);
        if (snap !== null) {
          const restored = restoreAfterFailedSend(snap, result.errorMessage ?? 'The send was refused.');
          deps.updateDraft(restored.text);
          deps.updateAttachments(restored.attachments);
          deps.setNotice(restored.notice);
        }
      } else {
        echoes.current.retireOnDurable(payload.rpcId);
        setRecall(freshRecall(deps.promptHistory ?? []));
        deps.setNotice('');
      }
    } catch (error) {
      const snap = echoes.current.fail(payload.rpcId);
      if (snap !== null) {
        const restored = restoreAfterFailedSend(
          snap, error instanceof Error ? error.message : 'The send failed.');
        deps.updateDraft(restored.text);
        deps.updateAttachments(restored.attachments);
        deps.setNotice(restored.notice);
      }
    } finally { setSubmitting(false); }
  };

  const submitWith = (gesture: SubmitGesture): void => {
    const plan = planSubmit({
      posture: deps.posture, busy: deps.busy, text: deps.draft,
      attachmentCount: deps.attachments.length,
      intakeInFlight: deps.intakeInFlight === true,
      approvalPending: deps.approvalPending === true, gesture,
    });
    void execute(plan, deps.draft);
  };
  const submitText = (text: string, gesture: SubmitGesture = 'enter'): void => { void execute(planSubmit({ posture: deps.posture, busy: deps.busy, text, attachmentCount: deps.attachments.length, intakeInFlight: deps.intakeInFlight === true, approvalPending: deps.approvalPending === true, gesture }), text); };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.defaultPrevented) return;
    const guard = guardKey({
      key: e.key, isComposing: e.nativeEvent.isComposing,
      keyCode: e.nativeEvent.keyCode, repeat: e.repeat,
      defaultPrevented: e.defaultPrevented,
      compositionEndedAtMs: compositionEndedAt.current, nowMs: Date.now(),
    });
    const primary = e.ctrlKey || e.metaKey;
    if (primary && e.key.toLowerCase() === 'r' && !e.altKey) {
      if (!guard.allowed) return;
      e.preventDefault(); openSearch(); return;
    }
    if (search.open) return;
    if (picker !== null) {
      const filtered = filterMentionItems(picker.items,
        activeMentionAt(deps.draft, deps.caret)?.query ?? '');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!guard.allowed) return;
        e.preventDefault();
        setPicker((p) => p === null ? p : {
          ...p,
          index: Math.max(0, Math.min(Math.max(filtered.length - 1, 0),
            p.index + (e.key === 'ArrowDown' ? 1 : -1))),
        });
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        if (!guard.allowed) return;
        const item = filtered[Math.min(picker.index, filtered.length - 1)];
        if (item !== undefined) { e.preventDefault(); selectMention(item); }
        return;
      }
      if (e.key === 'Escape') {
        if (!guard.allowed) return;
        e.preventDefault(); closePicker(); deps.focusCaret(deps.caret); return;
      }
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (!guard.allowed) return;
      const key = e.key === 'ArrowUp' ? 'ArrowUp' : 'ArrowDown';
      if (shouldRecall({ key, text: deps.draft, caret: deps.caret })) {
        const result = key === 'ArrowUp'
          ? recallOlder(recall, deps.draft) : recallNewer(recall, deps.draft);
        if (result.text !== deps.draft || result.recall !== recall) {
          e.preventDefault();
          setRecall(result.recall);
          deps.updateDraft(result.text);
          deps.focusCaret(result.text.length);
        }
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (!guard.allowed) return;
      e.preventDefault();
      submitWith(primary ? 'accelerated' : 'enter');
    }
  };

  const replaceConfirmed = (): void => {
    if (confirmBusy === null) return;
    const text = confirmBusy.text;
    setConfirmBusy(null);
    if (deps.onQueuedReplace !== undefined) deps.onQueuedReplace(text);
    else if (deps.onQueue !== undefined) {
      void deps.onQueue({ text, attachments: [...deps.attachments], rpcId: mintRpcId() });
    }
    deps.updateDraft('');
  };

  return {
    picker,
    pickerQuery: picker !== null
      ? (activeMentionAt(deps.draft, deps.caret)?.query ?? '') : '',
    selectMention,
    hoverPicker: (i: number): void =>
      setPicker((p) => (p === null ? p : { ...p, index: i })),
    search,
    onSearchQuery: (q: string): void => setSearch((s) => setHistoryQuery(s, q)),
    onSearchMove: (d: number): void => setSearch((s) => moveHistorySelection(s, d)),
    onSearchSelect: (i: number): void => setSearch((s) => ({ ...s, index: i })),
    searchAccept, searchCancel, historyScope: historyScopeState, onHistoryScopeChange: setSearchScope, submitText,
    evaluateMention, handleKeyDown, submitWith,
    confirmBusy, replaceConfirmed,
    dismissConfirm: (): void => setConfirmBusy(null),
    submitting, expansions,
  };
}
