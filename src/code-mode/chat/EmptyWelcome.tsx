import { Sparkles } from 'lucide-react';

export default function EmptyWelcome() {
  return (
    <div className="cm-welcome">
      <div className="cm-welcome-mark" aria-hidden>
        <Sparkles size={20} strokeWidth={1.6} />
      </div>
      <div className="cm-welcome-title">Redchats Code</div>
      <div className="cm-welcome-sub">Describe your task</div>
    </div>
  );
}
