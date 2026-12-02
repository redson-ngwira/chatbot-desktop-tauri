import { useCallback, useEffect, useRef } from 'react';
import { chatPath, readChatLocation } from '../../shared/lib/chatLocation';
import type { Chat } from '../../shared/types';
import type { useWorkspaceRoute } from './useWorkspaceRoute';
export function useChatNavigation({
  route,
  userId,
  currentId,
  busy,
  openConversation,
  startNewChat,
}: {
  route: ReturnType<typeof useWorkspaceRoute>;
  userId?: string;
  currentId?: string;
  busy: boolean;
  openConversation: (id: string, onLoaded?: (chat: Chat) => void) => Promise<void>;
  startNewChat: () => void;
}) {
  const current = useRef(currentId);
  current.current = currentId;
  const previousUser = useRef(userId);
  const openChat = useCallback(
    (id: string, onLoaded?: (chat: Chat) => void) =>
      new Promise<void>((resolve, reject) =>
        route.navigate(() => {
          void openConversation(id, onLoaded).then(resolve, reject);
        }),
      ),
    [route.navigate, openConversation],
  );
  const newChat = useCallback(() => route.navigate(startNewChat), [route.navigate, startNewChat]);
  useEffect(() => {
    route.rememberConversation(currentId);
  }, [currentId, route.rememberConversation]);
  useEffect(() => {
    if (previousUser.current && previousUser.current !== userId) {
      route.reset();
      startNewChat();
    }
    previousUser.current = userId;
  }, [userId, route.reset, startNewChat]);
  useEffect(() => {
    const restore = () => {
      if (!userId) return;
      const id = readChatLocation(location);
      if (id === current.current) return;
      if (busy) {
        history.replaceState(history.state, '', chatPath(current.current));
        return;
      }
      if (id) void openChat(id);
      else if (!id && current.current) newChat();
    };
    addEventListener('workspace:chat-route', restore);
    return () => removeEventListener('workspace:chat-route', restore);
  }, [userId, busy, openChat, newChat]);
  // Initial bookmarked chat. Later Back/Forward changes use the listener above.
  useEffect(() => {
    if (route.active || route.pluginsActive || route.schedules !== null) return;
    const id = readChatLocation(location);
    if (id && location.pathname === '/') {
      history.replaceState(history.state, '', chatPath(id) + location.search);
    } else if (!location.hash && location.href.endsWith('#')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    if (userId && id && id !== current.current) void openChat(id);
  }, [userId, openChat, route.active, route.pluginsActive, route.schedules]);
  return { openChat, newChat };
}
