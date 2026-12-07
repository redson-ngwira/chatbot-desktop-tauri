// Real conversation composition (F6, shell-owned): Timeline +
// ComposeBox driven by the ShellSession facade from
// useShellSession.ts. PendingTray rides ComposeBox's queued slot,
// DecisionCard rides Timeline's pendingApproval (live poll +
// recovered persisted), ContextUsage rides the composer footer;
// QuestionCard + live tool rows ride the coordinator seams
// (pendingQuestion/answerQuestion/skipQuestion/onLiveTool)
// structurally via conversation/useLiveSeams.ts, forwarded by
// useShellSession's facade (F21 wiring closeout).
// Pasted files upload through
// bridge/ports/upload.ts (chat's /api/uploads route) so tray
// entries carry a real uploadId instead of refusing sends.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildPromptIndex } from '../session/record/promptIndex.ts';
import { permissionsOf, queuedPromptOf } from '../session/record/schema.ts';
import type { AgentMode } from '../bridge/shapes/run.ts';
import { Timeline } from '../conversation/Timeline.tsx';
import { ComposeBox, type TrayAttachment } from '../conversation/ComposeBox.tsx';
import { ContextUsage } from '../conversation/ContextUsage.tsx';
import { ModeModelControls } from '../conversation/ModeModelControls.tsx';
import { QuestionCard } from '../conversation/QuestionCard.tsx';
import {
  answerFromCardText, questionRequestOf,
} from '../conversation/QuestionModel.ts';
import {
  useLiveToolCalls, usePendingQuestion, type LiveSeamSource,
} from '../conversation/useLiveSeams.ts';
import { ingestPastedFiles, type PasteFileLike } from '../conversation/PasteIntake.ts';
import { uploadAttachment } from '../bridge/ports/upload.ts';
import type { HistoryScope } from '../conversation/historyScope.ts';
import { contextUsageFromTask, decisionRequestFromPending, draftAttachmentsFromTray, turnAttachmentsFromTray, type ShellSession } from './compositionModel.ts';

export interface CodeConversationProps {
  session: ShellSession;
  activeTaskId?: string | null;
  attachments?: readonly TrayAttachment[];
  onAttachmentsChange?(attachments: TrayAttachment[]): void;
  expandAll?: boolean; onExpandAllChange?(v: boolean): void;
  onOpenFile?(path: string, line?: number | null): void;
  onOpenFolder(): void;
  defaultMode: AgentMode; defaultModelId?: string | null;
  onDefaultModeChange?(mode: AgentMode): void; onDefaultModelChange?(modelId: string): void;
  composerInsert?: { text: string; nonce: number } | null;
}

export function CodeConversation(props: CodeConversationProps) {
  const { session } = props;
  const activeTask = session.tasks.find((t) => t.id === (props.activeTaskId ?? session.activeTaskId)) ?? null;
  const activeId = activeTask?.id ?? null;
  const [draft, setDraft] = useState(''); const [internalAttachments, setInternalAttachments] = useState<TrayAttachment[]>([]);
  const [sending, setSending] = useState(false); const [historyScope, setHistoryScope] = useState<HistoryScope>('this-task');
  const attachments = props.attachments ?? internalAttachments;
  const attachmentsRef = useRef<TrayAttachment[]>([...attachments]);
  attachmentsRef.current = [...attachments];
  const memoryDrafts = useRef(new Map<string, { text: string; attachments: TrayAttachment[] }>());
  const draftOwner = useRef<string | null>(null); const insertNonce = useRef(0);

  const persistDraft = useCallback((taskId: string | null, text: string, atts: readonly TrayAttachment[]): void => {
    if (taskId !== null) {
      memoryDrafts.current.set(taskId, { text, attachments: [...atts] });
      void session.saveDraft(taskId, { text, attachments: draftAttachmentsFromTray([...atts]) });
    }
  }, [session]);

  const applyAttachments = useCallback((next: TrayAttachment[], taskId: string | null = activeId): void => {
    if (props.onAttachmentsChange !== undefined) props.onAttachmentsChange(next);
    else setInternalAttachments(next);
    persistDraft(taskId, draft, next);
  }, [activeId, draft, persistDraft, props]);

  useEffect(() => {
    if (activeId === null || draftOwner.current === activeId) return;
    const memory = memoryDrafts.current.get(activeId);
    if (memory !== undefined) {
      draftOwner.current = activeId; setDraft(memory.text);
      if (props.attachments === undefined) setInternalAttachments(memory.attachments);
      return;
    }
    if (draftOwner.current === null) { draftOwner.current = activeId; return; }
    draftOwner.current = activeId;
    let cancelled = false;
    void session.loadDraft(activeId).then((loaded) => {
      if (cancelled || draftOwner.current !== activeId) return;
      setDraft(loaded?.text ?? '');
      if (props.attachments === undefined) {
        setInternalAttachments((loaded?.attachments ?? []).map((a) => ({
          id: a.uploadId, label: a.name ?? a.uploadId, uploadId: a.uploadId, mime: a.mime, provenance: 'pasted-file' as const,
        })));
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    const insert = props.composerInsert;
    if (insert == null || insert.nonce === insertNonce.current) return;
    insertNonce.current = insert.nonce;
    setDraft((prev) => {
      const next = prev === '' ? insert.text : `${prev}\n${insert.text}`;
      persistDraft(activeId, next, attachments);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.composerInsert]);

  const busyThis = activeTask !== null && session.busyTaskId === activeTask.id;
  const busy = busyThis || sending;
  const livePending = busyThis ? session.livePendingApproval : null;
  const recoveredPending = livePending === null ? decisionRequestFromPending(activeTask?.pendingApproval, true) : null;
  const mode: AgentMode = activeTask?.mode ?? props.defaultMode;
  const modelId = activeTask?.modelId ?? props.defaultModelId ?? session.defaultModelId;
  const pooled = useMemo(() => buildPromptIndex(session.tasks).entries, [session.tasks]);
  const promptHistory = useMemo(() => (activeTask?.turns ?? []).filter((t) => t.role === 'user').map((t) => t.content), [activeTask]);
  const queued = activeTask !== null ? queuedPromptOf(activeTask) : null;
  const seamSource = session as ShellSession & LiveSeamSource;
  const liveTools = useLiveToolCalls(seamSource, busyThis);
  const question = usePendingQuestion(seamSource, busyThis);
  const pendingQuestion = question.pending;
  const [pasteNotice, setPasteNotice] = useState('');
  const [pasteUploading, setPasteUploading] = useState(false);

  const handlePasteFiles = (files: PasteFileLike[]): void => {
    const taskId = activeId;
    setPasteUploading(true);
    setPasteNotice('');
    void ingestPastedFiles(files, {
      upload: (f) => uploadAttachment(f.file, { name: f.name }),
      onAttachment: (a) => applyAttachments([...attachmentsRef.current, {
        id: `paste-${a.uploadId}`, label: a.label, uploadId: a.uploadId,
        mime: a.mime, provenance: a.provenance,
      }], taskId),
      onNotice: setPasteNotice,
    }).catch(() => undefined).finally(() => setPasteUploading(false));
  };

  const ensureTask = async (): Promise<string | null> => {
    if (activeTask !== null) return activeTask.id;
    if (session.root === null) return null;
    const created = await session.createTask();
    if (created !== null) {
      memoryDrafts.current.set(created, { text: draft, attachments: [...attachments] });
      draftOwner.current = created;
    }
    return created;
  };

  const handleSend = async (payload: { text: string; attachments: TrayAttachment[] }) => {
    const mapped = turnAttachmentsFromTray(payload.attachments);
    if (!mapped.ok) return { ok: false, errorMessage: mapped.message };
    const taskId = await ensureTask();
    if (taskId === null) return { ok: false, errorMessage: 'Open a project folder first — tasks live inside a project.' };
    setSending(true);
    try {
      const result = await session.sendToTask(taskId, payload.text, {
        mode, accountId: session.accountId,
        ...(mapped.attachments.length > 0 ? { attachments: mapped.attachments } : {}),
      });
      if (!result.ok) return { ok: false, errorMessage: result.errorMessage ?? 'The send was refused.' };
      memoryDrafts.current.delete(taskId);
      await session.clearDraft(taskId);
      return { ok: true };
    } finally { setSending(false); }
  };

  const handleQueueLike = (gesture: 'queue' | 'steer') => async (payload: { text: string }) => {
    if (activeTask === null) return { ok: false, errorMessage: 'Start a task first — there is no run to follow up on.' };
    const ok = await session.queuePrompt(activeTask.id, payload.text, gesture);
    return ok ? { ok: true } : { ok: false, errorMessage: 'Saving the follow-up failed. Retry to continue.' };
  };

  const onSelectMode = (next: AgentMode): void => {
    if (activeTask !== null) void session.updateTask(activeTask.id, { mode: next }); else props.onDefaultModeChange?.(next);
  };
  const onSelectModel = (id: string): string | void => {
    const model = session.models.find((m) => m.id === id);
    if (model?.unavailableReason !== undefined) return model.unavailableReason;
    if (activeTask !== null) void session.updateTask(activeTask.id, { modelId: id }); else props.onDefaultModelChange?.(id);
  };

  return (
    <div className="cm-conv-shell" data-conversation-task={activeId ?? ''}>
      <Timeline
        turns={activeTask?.turns ?? []} {...(busyThis ? { liveText: session.liveText } : {})} busy={busy}
        {...(busyThis && liveTools.length > 0 ? { liveTools } : {})}
        {...(session.root !== null ? { root: session.root } : {})}
        pendingApproval={livePending} recoveredApproval={recoveredPending}
        onDecideApproval={(callId, outcome, reason) => session.decideApproval(callId, outcome, reason)}
        onCancelApproval={(callId) => { session.dropApproval(callId); }}
        {...(props.onOpenFile !== undefined ? { onOpenFile: (path: string) => props.onOpenFile?.(path) } : {})}
        onEditResend={(text) => { setDraft(text); persistDraft(activeId, text, attachments); }}
        {...(props.expandAll !== undefined ? { expandAll: props.expandAll } : {})}
        {...(props.onExpandAllChange !== undefined ? { onExpandAllChange: props.onExpandAllChange } : {})}
      />
      {pasteNotice !== '' ? <p className="cm-conv-note" role="status">{pasteNotice}</p> : null}
      {pendingQuestion !== null ? (
        <QuestionCard request={questionRequestOf(pendingQuestion)}
          onAnswer={(label) => question.answer(answerFromCardText(pendingQuestion, label))}
          onAnswerIds={(answer) => question.answer({
            selectedOptionIds: answer.selectedOptionIds,
            optionIds: answer.selectedOptionIds,
            ...(answer.text !== undefined ? { text: answer.text } : {}),
          })}
          onSkip={question.dismiss} />
      ) : null}
      {question.notice !== '' ? <p className="cm-conv-note" role="alert">{question.notice}</p> : null}
      <ComposeBox
        value={draft}
        onChange={(v) => {
          setDraft(v);
          if (activeId !== null) memoryDrafts.current.set(activeId, { text: v, attachments: [...attachments] });
        }}
        onDraftChange={({ text, attachments: atts }) => persistDraft(activeId, text, atts)}
        onSend={handleSend} onQueue={handleQueueLike('queue')} onSteer={handleQueueLike('steer')}
        onInterruptSend={() => session.stop()} onStop={() => session.stop()}
        busy={busy} hasFolder={session.root !== null} hasCatalogModel={session.models.length > 0}
        approvalPending={livePending !== null}
        attachments={[...attachments]}
        onAttachmentsChange={(next) => applyAttachments(next)}
        onPasteFiles={handlePasteFiles}
        intakeInFlight={pasteUploading}
        dictationStrip
        onOpenFolder={props.onOpenFolder} onRefreshModels={() => { void session.refreshCatalog(); }}
        promptHistory={promptHistory} pooledHistory={pooled}
        {...(activeId !== null ? { currentTaskId: activeId } : {})}
        historyScope={historyScope} onHistoryScopeChange={setHistoryScope}
        queued={queued !== null ? { text: queued.text, ...(queued.deliveryPhase !== undefined ? { deliveryPhase: queued.deliveryPhase } : {}) } : null}
        onQueuedEditBack={() => {
          if (activeTask !== null) void session.popQueued(activeTask.id).then((text) => { if (text !== null) setDraft(text); });
        }}
        onQueuedRemove={() => { if (activeTask !== null) void session.popQueued(activeTask.id); }}
        isBlank={activeTask === null || activeTask.turns.length === 0}
        modelControls={(
          <ModeModelControls
            models={session.models} selectedModelId={modelId}
            effectiveModelId={activeTask?.headerSnapshot?.effectiveModelId ?? null}
            onSelectModel={onSelectModel} mode={mode} onSelectMode={onSelectMode} busy={busy}
            {...(activeTask !== null ? { permissions: permissionsOf(activeTask), onPermissionsChange: (p: NonNullable<ReturnType<typeof permissionsOf>>) => { void session.updateTask(activeTask.id, { permissions: p }); } } : {})}
            approvalPending={livePending !== null} folderReady={session.root !== null}
          />
        )}
        contextUsage={activeTask !== null ? (
          <ContextUsage usage={contextUsageFromTask(activeTask)} windowTokens={activeTask.headerSnapshot?.contextWindow} />
        ) : undefined}
        textareaId="cm-conversation-composer"
      />
      {session.catalogNotice !== null && session.models.length === 0 ? <p className="cm-conv-note" role="status">{session.catalogNotice}</p> : null}
    </div>
  );
}
