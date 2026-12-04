import { attachmentPolicy } from '../chat/composer/attachmentPolicy';
import type { Dispatch, SetStateAction } from 'react';
import type { Attachment, Chat, CreationMode, Message } from '../../shared/types';
import type { LibrarySource } from './types';
export function useLibraryActions({
  busy,
  loadingChat,
  files,
  setFiles,
  setDraft,
  newChat,
  setMode,
  openChat,
  onTarget,
  onHistory,
  closeDialog,
  notify,
}: {
  busy: boolean;
  loadingChat: boolean;
  files: Attachment[];
  setFiles: Dispatch<SetStateAction<Attachment[]>>;
  setDraft: Dispatch<SetStateAction<string>>;
  newChat: () => void;
  setMode: (mode: CreationMode) => void;
  openChat: (id: string, onLoaded?: (chat: Chat) => void) => Promise<void>;
  onTarget: (conversationId: string, messageId: string) => void;
  onHistory: (message: Message) => void;
  closeDialog: () => void;
  notify: (text: string) => void;
}) {
  const onLibrarySource = (source: LibrarySource) => {
    if (busy) return;
    void openChat(source.conversationId, (chat) => {
      onTarget(source.conversationId, source.messageId);
      if (source.versionId) {
        const message = chat.messages.find((m) => m.id === source.messageId);
        if (message) onHistory(message);
      }
    });
  };
  const onLibraryCreate = (mode: CreationMode) => {
    if (busy) return;
    newChat();
    setMode(mode);
  };
  const onLibraryAttach = (file: Attachment, question?: string) => {
    if (busy || loadingChat) return;
    const attached = files.some((v) => v.id === file.id);
    const prompt = question?.trim();
    if (attached && !prompt) {
      notify('This file is already attached.');
      return;
    }
    if (!attached && files.length >= attachmentPolicy().maxFiles) {
      notify(
        `Attach up to ${attachmentPolicy().maxFiles} files. Remove an attachment before adding another.`,
      );
      return;
    }
    if (
      !attached &&
      files.reduce((sum, f) => sum + (f.size || 0), 0) + (file.size || 0) >
        attachmentPolicy().maxBytes
    ) {
      notify('These files exceed the total attachment size limit. Remove a file first.');
      return;
    }
    if (!attached)
      setFiles([...files, { id: file.id, name: file.name, mime: file.mime, size: file.size }]);
    if (prompt)
      setDraft((previous) => (previous.trim() ? previous.trimEnd() + '\n\n' + prompt : prompt));
    closeDialog();
    requestAnimationFrame(() => window.dispatchEvent(new Event('chat:focus')));
  };
  return { onLibrarySource, onLibraryCreate, onLibraryAttach };
}
