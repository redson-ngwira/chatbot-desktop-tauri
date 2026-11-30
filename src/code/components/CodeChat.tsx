import { Bot } from 'lucide-react';
import ApprovalCard from './ApprovalCard';
import ChatMessage from './ChatMessage';
import Composer from './Composer';
import type { useCodeSession } from '../hooks/useCodeSession';

type Session = ReturnType<typeof useCodeSession>;

interface Props {
  project: string;
  branch: string;
  session: Session;
  onBack: () => void;
}

export default function CodeChat({ project, branch, session, onBack }: Props) {
  const title =
    session.messages.find((turn) => turn.role === 'user')?.content.slice(0, 42) ||
    'New coding task';
  const empty = session.messages.length === 0;

  return (
    <section className="code-chat">
      <header className="code-chat-head">
        <button className="code-chat-back" onClick={onBack} aria-label="Back to chat">
          ←
        </button>
        <strong>{title}</strong>
        {session.approvals.length > 0 && <span className="code-awaiting">Awaiting approval</span>}
      </header>
      <div className="code-chat-scroll">
        {empty ? (
          <div className="code-empty-state">
            <Bot size={38} strokeWidth={1.4} />
            <h2>What should we build in {project || 'this project'}?</h2>
          </div>
        ) : (
          session.messages.map((turn, index) => (
            <ChatMessage key={`${turn.role}-${index}`} turn={turn} />
          ))
        )}
        {session.approvals[0] && (
          <ApprovalCard request={session.approvals[0]} onSubmit={session.respond} />
        )}
      </div>
      <Composer
        project={project}
        branch={branch}
        model={session.model}
        models={session.models}
        draft={session.draft}
        busy={session.busy}
        autoApprove={session.autoApprove}
        onDraft={session.setDraft}
        onModel={session.setModel}
        onAutoApprove={session.setAutoApprove}
        onSend={() => void session.send()}
      />
    </section>
  );
}
