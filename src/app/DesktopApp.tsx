import { useCallback, useEffect, useState } from 'react';
import { ChatApp } from '@workspace/chat-ui';
import CodeWorkspace from '../code/CodeWorkspace';

export default function DesktopApp() {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).has('code'));

  useEffect(() => {
    const open = () => setCode(true);
    const shortcuts = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        setCode(true);
      }
    };
    window.addEventListener('redchats:open-code', open);
    window.addEventListener('keydown', shortcuts);
    return () => {
      window.removeEventListener('redchats:open-code', open);
      window.removeEventListener('keydown', shortcuts);
    };
  }, []);

  useEffect(() => {
    const url = new URL(location.href);
    if (code) url.searchParams.set('code', '1');
    else url.searchParams.delete('code');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }, [code]);

  const leaveCode = useCallback(() => setCode(false), []);
  if (code) return <CodeWorkspace onBack={leaveCode} />;

  return (
    <>
      <ChatApp />
      <button
        className="code-launch"
        onClick={() => setCode(true)}
        title="Open native Code workspace (Ctrl/Cmd+Shift+C)"
      >
        Code
      </button>
    </>
  );
}
