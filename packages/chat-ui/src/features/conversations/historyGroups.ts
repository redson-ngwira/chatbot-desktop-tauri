import type { Conversation } from '../../shared/types';

export function historyGroups(chats: Conversation[], now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).getTime();
  const month = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30).getTime();
  let previous = '';
  return [...chats]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
    .map((chat) => {
      const group = chat.pinned
        ? 'Pinned'
        : chat.updatedAt >= today
          ? 'Today'
          : chat.updatedAt >= yesterday
            ? 'Yesterday'
            : chat.updatedAt >= week
              ? 'Previous 7 days'
              : chat.updatedAt >= month
                ? 'Previous 30 days'
                : 'Older';
      const heading = group === previous ? '' : group;
      previous = group;
      return { chat, heading };
    });
}
