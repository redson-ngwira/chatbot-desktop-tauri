import { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, ChevronDown, FileCode2, Mic, Monitor, X } from 'lucide-react';
import type { CodeDataSource } from '../app/data.ts';
import AttachButton from './AttachButton.tsx';
import MentionMenu, { DEMO_FILES, type MentionFile } from './MentionMenu.tsx';
import ModePanel, { MODE_META } from './ModePanel.tsx';
import McpPanel from './McpPanel.tsx';
import ModelMenu, { DEMO_MODELS } from './ModelMenu.tsx';
import SlashMenu from './SlashMenu.tsx';
import {
  MODE_PLACEHOLDERS, contextChipLabel, cycleMode, detectTrigger, insertTokenAtCaret, resolveSendButton, resolveSendKey,
  type ComposerMode, type ContextChip, type ModelOption, type SendAction, type TriggerKind,
} from './composerLogic.ts';
import {
  speechRecognitionAvailable, startDictation,
} from './composerSupport.ts';
import './composer.css';

type OpenMenu = 'mode' | 'model' | 'mention' | 'slash' | 'mcp' | null;

export interface ComposerSendContext {
  mode: ComposerMode;
  modelId: string;
  action: Exclude<SendAction, 'newline' | 'none'>;
  /** Editor-selection references attached to this send (parent-owned). */
  chips: ContextChip[];
}

export default function Composer({
  data, files = DEMO_FILES, models: modelsProp,
  initialMode = 'code', initialModelId, initialText = '', chips = [], onRemoveChip, locationRow = true, onOpenMcpManage, onSend, onStop, onModeChange, onModelChange, onOpenCanvas,
}: {
  data?: CodeDataSource;
  files?: MentionFile[];
  models?: ModelOption[];
  /** Editor-selection reference chips rendered inside the card. */
  chips?: ContextChip[];
  onRemoveChip?: (id: string) => void;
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
  const [mode, setMode] = useState<ComposerMode>(initialMode);
  // Real catalog: CodeDataSource.models() ({id,label,facts}); DEMO_MODELS otherwise.
  const models: ModelOption[] = modelsProp ?? (data
    ? data.models().map((m) => ({ id: m.id, name: m.label, fact: m.unavailable ?? m.facts, unavailable: m.unavailable }))
    : DEMO_MODELS);
  const [modelId, setModelId] = useState(
    initialModelId ?? models.find((m) => m.id === 'auto/best-free')?.id ?? models[0]?.id ?? '');
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [trigger, setTrigger] = useState<{ kind: TriggerKind; query: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [speechOk] = useState(speechRecognitionAvailable);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const caretRef = useRef(0);

  const hasText = text.trim().length > 0;
  // Screenshot placeholders: empty "Plan, Build, / for skills, @ for context"; thread "Send follow-up"; modes swap their own.
  const placeholder = sending ? 'Send follow-up'
    : (MODE_PLACEHOLDERS[mode] ?? (locationRow ? 'Send follow-up' : 'Plan, Build, / for skills, @ for context'));
  const ModeIcon = mode !== 'code' ? MODE_META[mode].icon : null;
  const sendButton = resolveSendButton({ isSending: sending, hasText });

  const focusAt = (caret: number) => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus();
    ta.setSelectionRange(caret, caret);
    caretRef.current = caret;
  };
  const closeMenus = () => { setOpenMenu(null); setTrigger(null); };
  const doSend = (action: ComposerSendContext['action']) => {
    const value = text.trim();
    if (!value) return;
    onSend?.(value, { mode, modelId, action, chips });
    if (value.startsWith('/canvas')) onOpenCanvas?.();
    setSending(true);
    setText('');
    closeMenus();
    requestAnimationFrame(() => focusAt(0));
  };
  const doStop = () => { setSending(false); onStop?.(); };
  const selectToken = (token: string) => {
    const caret = caretRef.current || textareaRef.current?.selectionStart || text.length;
    const next = insertTokenAtCaret(text, caret, token);
    setText(next.value);
    closeMenus();
    requestAnimationFrame(() => focusAt(next.caret));
  };
  const openMentionAtCaret = () => {
    const caret = textareaRef.current?.selectionStart ?? text.length;
    setText(`${text.slice(0, caret)}@${text.slice(caret)}`);
    setTrigger({ kind: 'mention', query: '' });
    setOpenMenu('mention');
    requestAnimationFrame(() => focusAt(caret + 1));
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
        key: e.key, isSending: sending, metaKey: e.metaKey, ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey, hasText,
      });
      if (action === 'send' || action === 'force-send' || action === 'queue-or-steer') {
        e.preventDefault();
        doSend(action);
      }
    }
  };

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 180)}px`;
  }, [text]);

  const toggleDictation = () => {
    startDictation((spoken) => {
      const next = insertTokenAtCaret(text, caretRef.current || text.length, spoken);
      setText(next.value);
      requestAnimationFrame(() => focusAt(next.caret));
    });
  };
  const trackCaret = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    caretRef.current = e.currentTarget.selectionStart ?? text.length;
  };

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
          <SlashMenu query={trigger?.query ?? ''} onSelectToken={selectToken} />
        ) : null}
        {openMenu === 'mode' ? (
          <ModePanel
            mode={mode}
            onModeChange={(m) => { setMode(m); onModeChange?.(m); }}
            onClose={() => setOpenMenu(null)}
            onAttach={() => { setOpenMenu(null); openMentionAtCaret(); }}
            onOpenMcp={() => setOpenMenu('mcp')}
          />
        ) : null}
        {openMenu === 'mcp' ? (
          <McpPanel onBack={() => setOpenMenu('mode')} onManage={onOpenMcpManage} />
        ) : null}
        {mode !== 'code' ? (
          <div className="cm-resume-row">
            <button
              type="button"
              className="cm-resume-pill"
              aria-disabled="true"
              title="Resume isn't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              Resume
            </button>
          </div>
        ) : null}
        <div className="cm-composer-card">
          {chips.length > 0 ? (
            <div className="cm-chips" aria-label="Attached context">
              {chips.map((chip) => {
                const label = contextChipLabel(chip);
                return (
                  <span key={chip.id} className="cm-chip">
                    <FileCode2 size={13} className="cm-chip-icon" aria-hidden />
                    <span className="cm-chip-file">{chip.file}</span>
                    <span className="cm-chip-lines">
                      {chip.startLine === chip.endLine
                        ? `L${chip.startLine}`
                        : `L${chip.startLine}-${chip.endLine}`}
                    </span>
                    {onRemoveChip ? (
                      <button
                        type="button"
                        className="cm-chip-remove"
                        aria-label={`Remove ${label}`}
                        onClick={() => onRemoveChip(chip.id)}
                      >
                        <X size={12} aria-hidden />
                      </button>
                    ) : null}
                  </span>
                );
              })}
            </div>
          ) : null}
          <div className="cm-input-row">
            {mode !== 'code' && ModeIcon ? (
              <span className={`cm-mode-chip cm-mode-chip--${mode}`}>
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
              onChange={handleTextChange} onSelect={trackCaret} onClick={trackCaret} />
          </div>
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
            <button type="button" className="cm-send-btn"
              data-disabled={sendButton === 'none' || undefined}
              data-voice={sendButton === 'none' || undefined}
              aria-label={sendButton === 'stop' ? 'Stop' : sendButton === 'none' ? 'Dictation' : sending ? 'Send follow-up' : 'Send'}
              disabled={sendButton === 'none' && !speechOk}
              onClick={() => {
                if (sendButton === 'stop') doStop();
                else if (sendButton === 'send') doSend(sending ? 'queue-or-steer' : 'send');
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
          <button type="button" className="cm-location-btn" aria-disabled="true"
            title="Environment picker isn't available in this preview"
            onClick={(event) => event.preventDefault()}>
            <Monitor size={13} aria-hidden /> This Computer <ChevronDown size={13} aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
