import { useLayoutEffect, useRef, useState } from 'react';

const NEAR_BOTTOM_PX = 80;

export function useThreadFollow(sessionId: string | null | undefined, messageCount: number) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const following = useRef(true);
  const previousCount = useRef(0);
  const [atBottom, setAtBottom] = useState(true);
  const [newMsgCount, setNewMsgCount] = useState(0);
  const hasContent = messageCount > 0;

  function scrollToBottom() {
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
    following.current = true;
    setAtBottom(true);
    setNewMsgCount(0);
  }

  useLayoutEffect(() => {
    previousCount.current = 0;
    scrollToBottom();
  }, [sessionId]);

  useLayoutEffect(() => {
    const added = Math.max(0, messageCount - previousCount.current);
    previousCount.current = messageCount;
    if (following.current) scrollToBottom();
    else if (added > 0) setNewMsgCount((count) => count + added);
  }, [messageCount]);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const scroll = scrollRef.current;
    if (!content || !scroll || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (following.current) scroll.scrollTop = scroll.scrollHeight;
    });
    observer.observe(content);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [sessionId, hasContent]);

  function onScroll() {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const nearBottom = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < NEAR_BOTTOM_PX;
    following.current = nearBottom;
    setAtBottom(nearBottom);
    if (nearBottom) setNewMsgCount(0);
  }

  return {
    scrollRef, contentRef, atBottom, newMsgCount, onScroll, scrollToBottom,
    dismissCount: () => setNewMsgCount(0),
  };
}
