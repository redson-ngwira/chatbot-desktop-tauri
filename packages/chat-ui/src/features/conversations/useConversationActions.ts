import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { historyAPI } from '../history/api';
import { workspace } from '../../shared/graphql/workspace';
import type { Conversation } from '../../shared/types';
interface Options {
  current: Conversation | null;
  setCurrent: Dispatch<SetStateAction<Conversation | null>>;
  setChats: Dispatch<SetStateAction<Conversation[]>>;
  newChat: () => void;
  notify: (message: string) => void;
  onClose: () => void;
}
export function useConversationActions({
  current,
  setCurrent,
  setChats,
  newChat,
  notify,
  onClose,
}: Options) {
  const [target, setTarget] = useState<Conversation | null>(null);
  const [title, setTitle] = useState('');
  const [mutationBusy, setMutationBusy] = useState(false);
  async function pin(chat: Conversation) {
    try {
      const updated = await workspace.update(chat.id, { pinned: !chat.pinned });
      setChats((list) =>
        list
          .map((c) => (c.id === updated.id ? updated : c))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),
      );
      if (current?.id === updated.id) setCurrent(updated);
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function archive(chat: Conversation) {
    try {
      await historyAPI.manage({ action: 'archive', scope: 'selected', ids: [chat.id] });
      setChats((previous) => previous.filter((value) => value.id !== chat.id));
      notify('Conversation archived. Restore it from Archived chats whenever you need it.');
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function mutate(kind: 'rename' | 'delete') {
    if (!target) return;
    setMutationBusy(true);
    try {
      if (kind === 'delete') {
        await workspace.remove(target.id);
        if (current?.id === target.id) newChat();
        setChats((list) => list.filter((c) => c.id !== target.id));
      } else {
        const updated = await workspace.update(target.id, { title });
        setChats((list) => list.map((c) => (c.id === target.id ? updated : c)));
        if (current?.id === target.id) setCurrent(updated);
      }
      onClose();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setMutationBusy(false);
    }
  }
  return { target, setTarget, title, setTitle, mutationBusy, pin, archive, mutate };
}
