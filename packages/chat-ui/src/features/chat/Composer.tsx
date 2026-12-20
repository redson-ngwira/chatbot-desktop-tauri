import NavigationGlyph from '../../shared/brand/NavigationGlyph';
import { createPortal } from 'react-dom';
import { useFileDrop } from './composer/useFileDrop';
import { attachmentPolicy } from './composer/attachmentPolicy';
import CommandMenu from './composer/commands/CommandMenu';
import { parseCommand } from './composer/commands/parser';
import { appAlias, appMentionQuery } from './composer/commands/appMentions';
import { commandCatalog } from './composer/commands/catalog';
import { useCommandMenu } from './composer/commands/useCommandMenu';
import { Eye, Pencil, Puzzle } from 'lucide-react';
import MarkdownContent from './rendering/MarkdownContent';
import type { CommandContext } from './composer/commands/types';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction, type ReactNode } from 'react';
import { ArrowUp, FileText, LoaderCircle, Square, X, Globe, Mic } from 'lucide-react';
import type { Attachment, CreationMode, Message } from '../../shared/types';
import { creationModeLabels } from '../../shared/types';
import ComposerTools from './composer/ComposerTools';
import { clipboardFiles } from './composer/clipboard';
import { readClientClipboardFiles } from '../../shared/lib/client';
import { usePromptRecall } from './composer/usePromptRecall';
import AttachmentTray from './composer/AttachmentTray';
import { useAttachments } from './composer/useAttachments';

export default function Composer({
  messages = [],
  commandContext,
  searchHistory = false,
  setSearchHistory,
  skillsSlot,
  pluginsSlot,
  appsMenu,
  skillsMenu,
  onSkills,
  onLibrary,
  sendWithEnter = true,
  draft,
  setDraft,
  files,
  setFiles,
  busy,
  canSend = true,
  stopping = false,
  onSend,
  onStop,
  onError,
  memoryLocked = false,
  disableMemory,
  setDisableMemory,
  webSearch,
  setWebSearch,
  canSearch,
  canUpload,
  onLogin,
  canPDF,
  canNativeAudio = false,
  canVideo = false,
  canVision = true,
  maxImages = 20,
  mode,
  setMode,
  canImage,
  canTranscribe,
  canVoice = canTranscribe,
  onVoice,
  onDictate,
  workMode = false,
  submittingWork = false,
  workControls,
  modelControl,
}: {
  messages?: Message[];
  commandContext?: CommandContext;
  searchHistory?: boolean;
  setSearchHistory?: (value: boolean) => void;
  skillsSlot?: ReactNode;
  pluginsSlot?: ReactNode;
  appsMenu?: ReactNode;
  skillsMenu?: ReactNode;
  onSkills?: () => void;
  onLibrary?: () => void;
  sendWithEnter?: boolean;
  draft: string;
  setDraft: Dispatch<SetStateAction<string>>;
  files: Attachment[];
  setFiles: Dispatch<SetStateAction<Attachment[]>>;
  busy: boolean;
  canSend?: boolean;
  stopping?: boolean;
  onSend: () => void;
  onStop: () => void;
  onError: (s: string) => void;
  memoryLocked?: boolean;
  disableMemory: boolean;
  setDisableMemory: (v: boolean) => void;
  webSearch: boolean;
  setWebSearch: (v: boolean) => void;
  canSearch: boolean;
  canUpload: boolean;
  onLogin: () => void;
  canPDF: boolean;
  canNativeAudio?: boolean;
  canVideo?: boolean;
  canVision?: boolean;
  maxImages?: number;
  mode: CreationMode;
  setMode: (m: CreationMode) => void;
  canImage: boolean;
  canTranscribe: boolean;
  canVoice?: boolean;
  onVoice: () => void;
  onDictate: () => void;
  workMode?: boolean;
  submittingWork?: boolean;
  workControls?: ReactNode;
  modelControl?: ReactNode;
}) {
  const [previewDraft, setPreviewDraft] = useState(false);
  const showingPreview = previewDraft && !!draft.trim();
  const text = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const { picker, reading, attach, tasks, previews, retryUpload, dismiss } = useAttachments({
    files,
    setFiles,
    setDraft,
    busy,
    work: workMode,
    canUpload,
    canPDF,
    canNativeAudio: mode !== 'image' && canNativeAudio,
    canVideo: mode !== 'image' && canVideo,
    canVision: mode === 'image' || canVision,
    maxImages: mode === 'image' ? 20 : Math.min(attachmentPolicy().maxFiles, maxImages),
    canTranscribe,
    onLogin,
    onError,
  });
  const drop = useFileDrop(form, attach, busy, onError);
  const commands = commandCatalog({
    context: commandContext,
    onSkills,
    mode,
    setMode,
    setSearch: setWebSearch,
    onAttach: () => (canUpload ? picker.current?.click() : onLogin()),
    onDictate: () => (canUpload ? onDictate() : onLogin()),
    onVoice: () => {
      const remaining = parseCommand(draft)?.arguments ?? draft.slice(1).trim();
      if (remaining.trim()) {
        onError('Send or clear your draft before starting a voice conversation.');
        return false;
      }
      if (canUpload) onVoice();
      else onLogin();
    },
    canAttach:
      files.length + tasks.filter((t) => t.status !== 'cancelled').length <
      attachmentPolicy().maxFiles,
    canSearch,
    canDictate: !!canTranscribe,
    canVoice: !!canVoice && !files.length,
    canImage,
  });
  const slash = useCommandMenu({
    draft,
    setDraft,
    entries: commands,
    editor: text,
    disabled: busy || reading,
    onError,
  });
  const mentions = useCommandMenu({
    draft,
    setDraft,
    entries: (commandContext?.plugins ?? []).map((plugin) => ({
      id: plugin.id,
      name: plugin.slug,
      label: plugin.name,
      description: plugin.description,
      group: 'Apps',
      icon: Puzzle,
      prefix: `@${appAlias(plugin.slug)} `,
      choose: () => commandContext?.onSelectPlugin?.(plugin.id),
    })),
    editor: text,
    disabled: busy || reading || !commandContext?.plugins?.length,
    onError,
    matchToken: appMentionQuery,
  });
  const submit = () => {
    if (canSend && !busy && !reading && !(mentions.open && mentions.submit()) && !slash.submit())
      onSend();
  };
  const recall = usePromptRecall(messages, setDraft, busy || reading);
  useEffect(() => {
    if (text.current) {
      text.current.style.height = 'auto';
      text.current.style.height = `${Math.min(text.current.scrollHeight, 180)}px`;
    }
  }, [draft]);
  useEffect(() => {
    const focus = () => text.current?.focus();
    window.addEventListener('chat:focus', focus);
    return () => window.removeEventListener('chat:focus', focus);
  }, []);
  return (
    <div className="composer-wrap">
      {drop.dragging &&
        drop.root &&
        createPortal(
          <div className="chat-file-drop" role="status">
            <div>
              <FileText size={34} />
              <strong>
                {busy
                  ? 'A response is in progress'
                  : !canUpload
                    ? 'Sign in to upload files'
                    : 'Drop files into this chat'}
              </strong>
              <p>
                {busy
                  ? 'Wait for it to finish before uploading.'
                  : !canUpload
                    ? 'Sign in, then drop your files here again.'
                    : 'Files upload immediately and appear beside your message.'}
              </p>
              <small>Images, documents, spreadsheets, audio and text files</small>
            </div>
          </div>,
          drop.root,
        )}
      <form
        ref={form}
        className={`composer ${workMode ? 'composer-work' : ''} ${busy ? 'composer-busy' : ''}`}
        onPaste={(e) => {
          const pasted = clipboardFiles(e.clipboardData);
          if (pasted.length) {
            e.preventDefault();
            void attach(pasted);
          } else if (e.nativeEvent.isTrusted) {
            const copiedFiles = e.clipboardData.getData('text/uri-list').split(/\r?\n/)
              .some((entry) => entry.trimStart().startsWith('file:'));
            if (!copiedFiles && e.clipboardData.getData('text/plain')) return;
            if (busy || !canUpload) return;
            const target = e.currentTarget;
            const read = readClientClipboardFiles();
            if (copiedFiles) e.preventDefault();
            void Promise.resolve(read).then((nativeFiles) => {
              if (!target.contains(document.activeElement)) return;
              if (nativeFiles?.length) return attach(nativeFiles);
              if (copiedFiles) onError('Drag the copied files here or attach them with +.');
            }).catch((error: unknown) => {
              if (target.contains(document.activeElement)) {
                onError(error instanceof Error ? error.message : 'The copied files could not be opened.');
              }
            });
          }
        }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
          setPreviewDraft(false);
        }}
      >
        <AttachmentTray
          files={files}
          tasks={tasks}
          previews={previews}
          busy={busy || reading}
          onRetry={retryUpload}
          onDismiss={dismiss}
          onRemove={(index) => setFiles((items) => items.filter((_, i) => i !== index))}
          onMove={(index, direction) =>
            setFiles((items) => {
              const target = index + direction;
              if (!items[index] || !items[target]) return items;
              const next = [...items];
              [next[index], next[target]] = [next[target], next[index]];
              return next;
            })
          }
        />
        {skillsSlot}
        {pluginsSlot}
        {mode !== 'chat' && mode !== 'image' && (
          <div className="creation-bar">
            <span>{creationModeLabels[mode]}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Use chat response"
              disabled={busy || reading}
              onClick={() => setMode('chat')}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div className="composer-entry">
          <div className="composer-controls-start">
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.zip,.mp4,.wav,.mp3,.m4a,.ogg,.webm,.flac,.aac,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.go,.html,.css,.sql,.yaml,.yml,.xml,.log,.rs,.java,.c,.cpp,.sh"
              onChange={(e) => void attach(e.target.files)}
            />
            <ComposerTools
              disabled={busy || reading}
              canAttach={
                files.length + tasks.filter((t) => t.status !== 'cancelled').length <
                attachmentPolicy().maxFiles
              }
              onAttach={() => (canUpload ? picker.current?.click() : onLogin())}
              onLibrary={workControls ? undefined : onLibrary}
              appsMenu={mode === 'image' ? undefined : appsMenu}
              skillsMenu={mode === 'image' ? undefined : skillsMenu}
              onImage={
                !workMode && canImage && mode !== 'image'
                  ? () => {
                      setMode('chat');
                      if (!draft.trim()) setDraft('Create an image of ');
                      requestAnimationFrame(() => text.current?.focus());
                    }
                  : undefined
              }
              onSearch={!workMode && canSearch && mode !== 'image' ? () => setWebSearch(!webSearch) : undefined}
              searching={webSearch}
              memoryLocked={memoryLocked}
              disableMemory={disableMemory}
              onMemory={setDisableMemory}
              onHistory={!workMode && canUpload && mode !== 'image' ? setSearchHistory : undefined}
              searchHistory={searchHistory}
              projects={workMode ? undefined : commandContext?.projects}
              projectId={commandContext?.projectId}
              onProject={commandContext?.onProject}
              onNewProject={commandContext?.onProjects}
            />
            {!workMode && webSearch && canSearch && (
              <button
                type="button"
                className="composer-search-chip"
                aria-label="Clear web search"
                disabled={busy}
                onClick={() => setWebSearch(false)}
              >
                <Globe size={14} />
                <X size={12} />
              </button>
            )}
          </div>
          {showingPreview ? (
            <div className="composer-markdown-preview" aria-label="Markdown preview">
              <MarkdownContent content={draft} showSourceDetails={false} />
            </div>
          ) : <textarea
            ref={text}
            {...(mentions.open ? mentions.inputProps : slash.inputProps)}
            onFocus={() => {
              slash.inputProps.onFocus();
              mentions.inputProps.onFocus();
            }}
            onBlur={() => {
              slash.inputProps.onBlur();
              mentions.inputProps.onBlur();
            }}
            onSelect={() => {
              slash.inputProps.onSelect();
              mentions.inputProps.onSelect();
            }}
            aria-label={workMode ? "Describe the task" : "Message Redchats"}
            readOnly={submittingWork}
            placeholder={workMode ? 'Describe the result you want…' : 'Write a message…'}
            rows={1}
            maxLength={32000}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              mentions.inputProps.onSelect();
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || submittingWork) return;
              if (mentions.keyDown(e)) return;
              if (slash.keyDown(e)) return;
              if (recall(e)) return;
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                (sendWithEnter || e.ctrlKey || e.metaKey)
              ) {
                e.preventDefault();
                submit();
              }
            }}
          />}
          <div className="composer-controls-end">
            {!!draft.trim() && (
              <button
                type="button"
                className="icon-button"
                aria-label={showingPreview ? 'Edit message' : 'Preview Markdown'}
                aria-pressed={showingPreview}
                title={showingPreview ? 'Edit message' : 'Preview Markdown'}
                onClick={() => {
                  setPreviewDraft(!showingPreview);
                  if (showingPreview) requestAnimationFrame(() => text.current?.focus());
                }}
              >
                {showingPreview ? <Pencil size={16} /> : <Eye size={16} />}
              </button>
            )}
            {modelControl}
            {(canTranscribe || canVoice) && (
              <>
                {canTranscribe && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Dictate a message"
                    title="Record and transcribe a voice message"
                    disabled={busy || reading}
                    onClick={() => (canUpload ? onDictate() : onLogin())}
                  >
                    <Mic size={18} />
                  </button>
                )}
                {canVoice && !busy && !draft.trim() && !files.length && (
                  <button
                    type="button"
                    className="icon-button voice-launch"
                    aria-label="Start voice conversation"
                    title="Voice conversation"
                    disabled={busy || reading}
                    onClick={() => (canUpload ? onVoice() : onLogin())}
                  >
                    <NavigationGlyph name="voice" size={19} />
                  </button>
                )}
              </>
            )}
            {busy ? (
              <button
                type="button"
                className="send-button stop-button"
                aria-label={stopping ? 'Stopping Work' : workMode ? 'Stop Work' : 'Stop response'}
                title={stopping ? 'Stopping Work' : workMode ? 'Stop Work' : 'Stop response'}
                disabled={stopping}
                onClick={onStop}
              >
                {stopping ? <LoaderCircle size={15} className="spin" aria-hidden /> : <Square size={15} fill="currentColor" />}
              </button>
            ) : draft.trim() || files.length || !canVoice ? (
              <button
                className="send-button"
                aria-label={workMode ? 'Start task' : 'Send message'}
                title={workMode ? 'Start task' : 'Send message'}
                disabled={!canSend || reading || (!draft.trim() && !files.length)}
              >
                <ArrowUp size={19} strokeWidth={2.2} />
              </button>
            ) : null}
          </div>
        </div>
        {workControls}
      </form>
      <CommandMenu
        state={mentions.open ? mentions : slash}
        anchor={form}
        appMentions={mentions.open}
        loading={!mentions.open && commandContext?.skillsLoading}
        error={mentions.open ? undefined : commandContext?.skillsError}
      />
      <p className="composer-disclaimer">
        Redchats can make mistakes. Check important information.
      </p>
    </div>
  );
}
