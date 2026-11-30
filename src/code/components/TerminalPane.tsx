import { TerminalSquare } from 'lucide-react';

export default function TerminalPane({ project }: { project: string }) {
  return (
    <div className="code-terminal-pane">
      <div className="code-pane-empty">
        <TerminalSquare size={32} strokeWidth={1.4} />
        <strong>Terminal</strong>
        <p>Local command execution is not wired to the backend yet.</p>
        <code>{project ? `${project} $ ` : '$ '}</code>
      </div>
    </div>
  );
}
