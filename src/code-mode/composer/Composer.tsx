import { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, ChevronDown, Mic, Monitor, X } from 'lucide-react';
import type { CodeDataSource, QueueOptions } from '../app/data.ts';
import AttachButton from './AttachButton.tsx';
import { AttachmentChips, ContextChips, QueuedChips } from './AttachmentChips.tsx';
import { uploadAttachment } from '../bridge/ports/upload.ts';
import MentionMenu, { DEMO_FILES, type MentionFile } from './MentionMenu.tsx';
import ModePanel, { MODE_META } from './ModePanel.tsx';
import McpPanel from './McpPanel.tsx';
import ModelMenu, { DEMO_MODELS } from './ModelMenu.tsx';
import SlashMenu from './SlashMenu.tsx';
import {
  resolvePromptMode, suggestComposerMode, workspaceContextFiles, MODE_CHIP_CLASS, MODE_PLACEHOLDERS, augmentSendText, cycleMode, detectTrigger, insertTokenAtCaret, resolveSendButton, resolveSendKey,
  updateAttachment, withAttachment, withoutAttachment,
  type AttachmentChip, type ComposerMode, type ContextChip, type ModelOption, type SendAction, type TriggerKind,
} from './composerLogic.ts';
import {
  speechRecognitionAvailable, startDictation,
} from './composerSupport.ts';
import { defaultComposerModel, useComposerEffects } from './useComposerEffects.ts';
import { useComposerQueue } from './useComposerQueue.ts';
import { isTauriEnvironment } from '../app/tauriEnv.ts';
import {
  canPickWorkspaceFolder, pickWorkspaceFolder, useWorkspaceState,
} from '../app/workspaceRoot.ts';
import './composer.css';

type OpenMenu = 'mode' | 'model' | 'mention' | 'slash' | 'mcp' | null;

export interface ComposerSendContext {
  mode: ComposerMode;
  modelId: string;
  action: Exclude<SendAction, 'newline' | 'none'>;
  /** Editor-selection references attached to this send (parent-owned). */
  chips: ContextChip[];
  /** File attachments staged for this send (done ones carry upload ids). */
  attachments: AttachmentChip[];
}

export default function Composer({
  skillWorkspace, promptSeed,
  data, externalSending, files: filesProp, models: modelsProp,
  initialMode = 'code', initialModelId, initialText = '', chips = [], onRemoveChip, locationRow = true, onOpenMcpManage, onSend, onStop, onModeChange, onModelChange, onOpenCanvas,
  sessionId, queuedMessages, onQueueMessage, onRemoveQueued,
}: {
  data?: CodeDataSource;
  skillWorkspace?: string;
  promptSeed?: { text: string; nonce: number };
  /** Host-owned streaming state; when set, drives the stop/sending UI. */
  externalSending?: boolean;
  files?: MentionFile[];
  models?: ModelOption[];
  /** Editor-selection reference chips rendered inside the card. */
  chips?: ContextChip[];
  onRemoveChip?: (id: string) => void;
  /** Session for host-backed queueing + sending state; queue props below wire the controlled follow-up queue. */
  sessionId?: string | null; queuedMessages?: string[];
  onQueueMessage?: (text: string, options?: QueueOptions) => Promise<unknown> | void;
  onRemoveQueued?: (index: number) => void;
  initialMode?: ComposerMode;
  initialModelId?: string;
  /** Seed text applied on mount (starter suggestions remount to reseed). */
  initialText?: string;
  /** Show the "This Computer" environment row under the card. */
  locationRow?: boolean;
  /** MCP panel Manage action (host opens Customize MCPs); absent = disabled. */
  onOpenMcpManage?: () => void;
  onSend?: (text: string, context: ComposerSendContext) => void;
  /** Opens the Canvas pane after a `/canvas…` send (host wires pane activation). */
  onOpenCanvas?: () => void;
  onStop?: () => void;
  onModeChange?: (mode: ComposerMode) => void;
  onModelChange?: (model: ModelOption) => void;
}) {
  const [text, setText] = useState(initialText);
  useEffect(() => {
    if (promptSeed) setText(promptSeed.text);
  }, [promptSeed?.nonce, promptSeed?.text]);
  const [mode, setMode] = useState<ComposerMode>(initialMode);
  const inTauri = isTauriEnvironment();
  // Demo fixtures only for the outside-Tauri preview; inside Tauri absent sources resolve honestly empty.
  const files: MentionFile[] = filesProp ?? (inTauri ? [] : DEMO_FILES);
  // Real catalog: CodeDataSource.models() ({id,label,facts}).
  const models: ModelOption[] = modelsProp ?? (data
    ? data.models().map((m) => ({ id: m.id, name: m.label, fact: m.unavailable ?? m.facts, unavailable: m.unavailable }))
    : inTauri ? [] : DEMO_MODELS);
  const workspace = useWorkspaceState();
  const canPickFolder = canPickWorkspaceFolder();
  const [modelId, setModelId] = useState(
    initialModelId ?? defaultComposerModel(models));
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [trigger, setTrigger] = useState<{ kind: TriggerKind; query: string } | null>(null);
  const [sending, setSending] = useState(false);
  const isSending = externalSending ?? sending;
  const [attachments, setAttachments] = useState<AttachmentChip[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachCounter = useRef(0);
  const [speechOk] = useState(speechRecognitionAvailable);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const caretRef = useRef(0);

  const hasText = text.trim().length > 0;
  const placeholder = isSending ? 'Send follow-up' : (MODE_PLACEHOLDERS[mode] ?? (locationRow ? 'Send follow-up' : 'Plan, Build, / for skills, @ for context'));
  const suggestedMode = suggestComposerMode(text, mode);
  const ModeIcon = mode !== 'code' ? MODE_META[mode].icon : null;
  const sendButton = resolveSendButton({ isSending, hasText });
  const queue = useComposerQueue({ data, sessionId, inTauri, isSending, queuedMessages, onQueueMessage, onRemoveQueued });

  const focusAt = (caret: number) => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus(); ta.setSelectionRange(caret, caret); caretRef.current = caret;
  };
  const closeMenus = () => { setOpenMenu(null); setTrigger(null); };
  const clearInput = () => { setAttachments([]); setText(''); closeMenus(); requestAnimationFrame(() => focusAt(0)); };
  const doSend = (action: ComposerSendContext['action']) => {
    const value = text.trim();
    if (!value) return;
    // A bare command opens the list. With a prompt it asks Agent to create a canvas.
    if (value === '/canvas') onOpenCanvas?.();
    else {
      // The desktop host applies steering at the next tool boundary.
      const resolved = resolvePromptMode(value, mode);
      onSend?.(resolved.text, { mode: resolved.mode, modelId, action, chips, attachments });
      setSending(true);
    }
    clearInput();
  };
  /** Queue while sending (Cursor parity): host-backed via the queue hook, never an ordinary send. */
  const doQueue = () => {
    const value = text.trim();
    if (!value) return;
    if (value === '/canvas') { onOpenCanvas?.(); clearInput(); return; }
    const resolved = resolvePromptMode(value, mode);
    if (queue.enqueue(augmentSendText(resolved.text, { mode: resolved.mode, chips, attachments }), { mode: resolved.mode, model: modelId || undefined, contextFiles: workspaceContextFiles(chips) })) clearInput();
  };
  const doStop = () => { setSending(false); onStop?.(); };
  /** Stage picked/pasted files through the upload port, chip per file. */
  const addFiles = (fileList: FileList | File[]) => {
    for (const file of Array.from(fileList)) {
      attachCounter.current += 1;
      const id = `attach-${attachCounter.current}`;
      setAttachments((list) => withAttachment(list, { id, name: file.name || 'file', status: 'uploading' }));
      void uploadAttachment(file)
        .then((u) => setAttachments((list) => updateAttachment(list, id, { status: 'done', uploadId: u.uploadId, name: u.name })))
        .catch((err: unknown) => setAttachments((list) => updateAttachment(list, id, { status: 'error', error: err instanceof Error ? err.message : String(err) })));
    }
  };
  const selectToken = (token: string) => {
    const caret = caretRef.current || textareaRef.current?.selectionStart || text.length;
    const next = insertTokenAtCaret(text, caret, token);
    setText(next.value);
    closeMenus();
    requestAnimationFrame(() => focusAt(next.caret));
  };
  const cycleModel = (dir: 1 | -1) => {
    if (models.length === 0) return;
    const i = models.findIndex((m) => m.id === modelId);
    const next = models[(i + dir + models.length) % models.length] ?? models[0];
    if (next) { setModelId(next.id); onModelChange?.(next); }
  };
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const caret = e.target.selectionStart ?? value.length;
    caretRef.current = caret;
    setText(value);
    const detected = detectTrigger(value, caret);
    setTrigger(detected ? { kind: detected.kind, query: detected.query } : null);
    setOpenMenu((current) => {
      if (detected) return detected.kind === 'mention' ? 'mention' : 'slash';
      return current === 'mention' || current === 'slash' ? null : current;
    });
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && openMenu) { e.preventDefault(); closeMenus(); return; }
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const next = cycleMode(mode, 1);
      setMode(next);
      onModeChange?.(next);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '.') {
      e.preventDefault(); setOpenMenu(openMenu === 'mode' ? null : 'mode'); return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '/') { e.preventDefault(); cycleModel(1); return; }
    if (e.target === textareaRef.current && e.key === 'Enter') {
      const action = resolveSendKey({
        key: e.key, isSending, metaKey: e.metaKey, ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey, hasText,
      });
      if (action === 'send' || action === 'force-send' || action === 'queue-or-steer') {
        e.preventDefault();
        if (action === 'queue-or-steer') doQueue(); else doSend(action);
      }
    }
  };

  useComposerEffects(textareaRef, text, modelId, models, setModelId);

  const toggleDictation = () => startDictation((spoken) => {
    const next = insertTokenAtCaret(text, caretRef.current || text.length, spoken);
    setText(next.value); requestAnimationFrame(() => focusAt(next.caret));
  });
  const trackCaret = (e: React.SyntheticEvent<HTMLTextAreaElement>) => { caretRef.current = e.currentTarget.selectionStart ?? text.length; };

  return (
    <div className="cm-composer" onKeyDown={handleKeyDown}>
      {openMenu ? (
        <button type="button" className="cm-menu-backdrop" aria-label="Close menu"
          onClick={() => { closeMenus(); requestAnimationFrame(() => textareaRef.current?.focus()); }} />
      ) : null}
      <div className="cm-composer-wrap">
        {openMenu === 'mention' ? (
          <MentionMenu query={trigger?.query ?? ''} files={files} onSelectToken={selectToken} />
        ) : null}
        {openMenu === 'slash' ? (
          <SlashMenu query={trigger?.query ?? ''} onSelectToken={selectToken} workspace={skillWorkspace}
            allowAgents={mode === 'code' || mode === 'multitask'}
            allowSkills={/^\s*\/[^\s]*$/.test(text.slice(0, caretRef.current))} />
        ) : null}
        {openMenu === 'mode' ? (
          <ModePanel
            mode={mode}
            onModeChange={(m) => { setMode(m); onModeChange?.(m); }}
            onClose={() => setOpenMenu(null)}
            onAttach={() => { setOpenMenu(null); fileInputRef.current?.click(); }}
            onOpenMcp={() => setOpenMenu('mcp')}
          />
        ) : null}
        {openMenu === 'mcp' ? (
          <McpPanel onBack={() => setOpenMenu('mode')} onManage={onOpenMcpManage} />
        ) : null}
        {/* No Resume pill: resume = picking that session in the sidebar. */}
        <input ref={fileInputRef} type="file" multiple hidden aria-label="Attach files"
          onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
        <QueuedChips items={queue.items} preview={queue.preview} note={queue.note} onRemove={queue.remove} />
        <div className="cm-composer-card">
          {chips.length > 0 ? <ContextChips chips={chips} onRemove={onRemoveChip} /> : null}
          {attachments.length > 0 ? (
            <AttachmentChips attachments={attachments}
              onRemove={(id) => setAttachments((list) => withoutAttachment(list, id))} />
          ) : null}
          <div className="cm-input-row">
            {mode !== 'code' && ModeIcon ? (
              <span className={MODE_CHIP_CLASS[mode]}>
                <ModeIcon size={13} aria-hidden />
                {MODE_META[mode].label}
                <button
                  type="button"
                  className="cm-mode-chip-remove"
                  aria-label={`Remove ${MODE_META[mode].label} mode`}
                  onClick={() => { setMode('code'); onModeChange?.('code'); }}
                >
                  <X size={12} aria-hidden />
                </button>
              </span>
            ) : null}
            <textarea ref={textareaRef} className="cm-composer-input" value={text} autoFocus
              placeholder={placeholder} aria-label="Message" rows={1}
              onChange={handleTextChange} onSelect={trackCaret} onClick={trackCaret}
              onPaste={(e) => { if (e.clipboardData.files.length > 0) { e.preventDefault(); addFiles(e.clipboardData.files); } }} />
          </div>
          {suggestedMode && !isSending ? (
            <button type="button" className="cm-mode-suggestion" onClick={() => {
              setMode(suggestedMode);
              onModeChange?.(suggestedMode);
            }}>Switch to {MODE_META[suggestedMode].label}</button>
          ) : null}
          <div className="cm-composer-bar">
            <AttachButton onClick={() => setOpenMenu(openMenu === 'mode' ? null : 'mode')} />
            <span className="cm-composer-spacer" />
            <ModelMenu models={models} selectedId={modelId} open={openMenu === 'model'}
              onOpenChange={(open) => setOpenMenu(open ? 'model' : null)}
              onModelChange={(model) => { setModelId(model.id); onModelChange?.(model); }} />
            <button type="button" className="cm-icon-btn" aria-label="Dictation"
              title={speechOk ? 'Dictation' : 'Dictation unavailable in this webview'}
              disabled={!speechOk} onClick={toggleDictation}>
              <Mic size={15} aria-hidden />
            </button>
            {inTauri && isSending && hasText && chips.length === 0 && attachments.length === 0 ? (
              <button type="button" className="cm-mode-suggestion" onClick={() => doSend('force-send')}>
                Steer
              </button>
            ) : null}
            <button type="button" className="cm-send-btn"
              data-disabled={sendButton === 'none' || undefined}
              data-voice={sendButton === 'none' || undefined}
              aria-label={sendButton === 'stop' ? 'Stop' : sendButton === 'none' ? 'Dictation' : isSending ? 'Queue message' : 'Send'}
              disabled={sendButton === 'none' && !speechOk}
              onClick={() => {
                if (sendButton === 'stop') doStop();
                else if (sendButton === 'send') { if (isSending) doQueue(); else doSend('send'); }
                else toggleDictation();
              }}>
              {sendButton === 'stop'
                ? <span className="cm-send-stop" aria-hidden />
                : sendButton === 'none'
                  ? <AudioLines size={16} aria-hidden />
                  : <ArrowUp size={16} aria-hidden />}
            </button>
          </div>
        </div>
      </div>
      {locationRow ? (
        <div className="cm-location-row">
          <button type="button" className="cm-location-btn"
            disabled={!canPickFolder}
            title={canPickFolder
              ? 'Choose workspace folder'
              : 'Workspace folder selection needs the desktop app with an account'}
            onClick={() => { void pickWorkspaceFolder(); }}>
            <Monitor size={13} aria-hidden /> {workspace.leaf ?? 'This Computer'}
            {canPickFolder ? <ChevronDown size={13} aria-hidden /> : null}
          </button>
        </div>
      ) : null}
    </div>
  );
}
