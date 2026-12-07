import { Zap } from 'lucide-react';

// Fixture slash commands. In Cursor `/` attaches a skill/command to one
// message (docs/agent/prompting); ours insert the `/name` token.
export const SLASH_COMMANDS = [
  { name: 'canvas', hint: 'Create a canvas — a live React panel beside the chat' },
  { name: 'compact', hint: 'Summarize and compact the conversation' },
  { name: 'continue', hint: 'Continue where the agent left off' },
  { name: 'review changes', hint: 'Review the current diff' },
] as const;

export default function SlashMenu({
  query,
  onSelectToken,
}: {
  query: string;
  onSelectToken: (token: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const commands = SLASH_COMMANDS.filter((c) => !q || c.name.toLowerCase().includes(q));
  return (
    <div className="cm-menu" data-align="left" role="menu" aria-label="Commands">
      {commands.map((cmd) => (
        <button
          key={cmd.name}
          type="button"
          className="cm-menu-row"
          role="menuitem"
          onClick={() => onSelectToken(`/${cmd.name}`)}
        >
          <Zap size={14} aria-hidden />
          <span>/{cmd.name}</span>
          <span className="cm-menu-fact">{cmd.hint}</span>
        </button>
      ))}
      {commands.length === 0 ? (
        <div className="cm-menu-group-label">No commands match “{query}”</div>
      ) : null}
    </div>
  );
}
