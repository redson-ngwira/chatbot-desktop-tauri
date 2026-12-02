const conversationPattern = /^[a-f0-9]{32}$/;

export function isConversationId(id: string) {
  return conversationPattern.test(id);
}

export function chatPath(id?: string) {
  return id && isConversationId(id) ? `/c/${id}` : '/';
}

export function readChatLocation(url: Pick<Location, 'pathname' | 'hash'>) {
  const route = /^\/c\/([a-f0-9]{32})\/?$/.exec(url.pathname);
  if (route) return route[1];
  const legacyId = url.hash.slice(1);
  return url.pathname === '/' && isConversationId(legacyId) ? legacyId : undefined;
}

// Background chat creation must not replace a Library route or its filters.
export function replaceChatLocation(id?: string) {
  if (
    location.pathname.startsWith('/library') ||
    location.pathname === '/plugins' ||
    location.pathname === '/work/schedules'
  )
    return;
  const search = id && readChatLocation(location) === id ? location.search : '';
  history.replaceState(history.state, '', chatPath(id) + search);
}
