import { useEffect, useState } from 'react';
import { ChatApp, EphemeralChat } from '@workspace/chat-ui';
import CodeWorkspace from '../code/CodeWorkspace';
import { callAPI } from '../runtime';
import MenuBar, { type HostSurface } from './MenuBar';
import './styles.css';

export default function HostApp() {
  const [surface, setSurface] = useState<HostSurface>('chat');
  const [model, setModel] = useState('');

  useEffect(() => {
    void callAPI<{ models?: string[] }>('/session')
      .then((session) => setModel(session.models?.[0] ?? ''))
      .catch(() => undefined);
  }, []);

  return (
    <div className="host">
      <MenuBar onSurface={setSurface} />
      {surface !== 'chat' && (
        <header className="host-header">
          <button onClick={() => setSurface('chat')}>← Chat</button>
          <strong>{surface === 'code' ? 'Code' : 'Temporary chat'}</strong>
        </header>
      )}
      <main className="host-content">
        {surface === 'chat' ? (
          <ChatApp />
        ) : surface === 'temporary' ? (
          <EphemeralChat mode="temporary" model={model} />
        ) : (
          <CodeWorkspace onBack={() => setSurface('chat')} />
        )}
      </main>
    </div>
  );
}
