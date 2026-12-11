import { Bot, Zap } from 'lucide-react';
import { useProjectContext } from '../settings/useProjectContext.ts';

// Fixture slash commands. In Cursor `/` attaches a skill/command to one
// message (docs/agent/prompting); ours insert the `/name` token.
export const SLASH_COMMANDS = [
  { name: 'canvas', hint: 'Create a canvas — a live React panel beside the chat' },
  { name: 'side', hint: 'Open a side chat for this conversation' },
  { name: 'compact', hint: 'Summarize and compact the conversation' },
  { name: 'continue', hint: 'Continue where the agent left off' },
  { name: 'review changes', hint: 'Review the current diff' },
] as const;

export default function SlashMenu({
  query,
  onSelectToken,
  workspace,
  allowSkills = true,
  allowAgents = true,
}: {
  query: string;
  onSelectToken: (token: string) => void;
  workspace?: string;
  allowSkills?: boolean;
  allowAgents?: boolean;
}) {
  const q = query.trim().toLowerCase();
  const context = useProjectContext(workspace, allowSkills);
  const reserved = new Set(['canvas', 'compact', 'continue', 'review', 'side', 'btw']);
  const agents = allowAgents && context.status === 'ready' ? context.context.agents ?? [] : [];
  for (const agent of agents) reserved.add(agent.name);
  const skills = context.status === 'ready'
    ? context.context.skills.filter((skill) => skill.policy.userInvocable && !reserved.has(skill.name)) : [];
  const commands = [
    ...agents.map((agent) => ({ name: agent.name, hint: agent.description, agent: true })),
    ...SLASH_COMMANDS.map((command) => ({ ...command, agent: false })),
    ...skills.map((skill) => ({ name: skill.name, hint: skill.description, agent: false })),
  ]
    .filter((command) => !q || command.name.includes(q)).slice(0, 30);
  return (
    <div className="cm-menu" data-align="left" role="menu" aria-label="Commands, skills and subagents">
      {commands.map((cmd) => (
        <button
          key={cmd.name}
          type="button"
          title={cmd.hint}
          className="cm-menu-row"
          role="menuitem"
          onClick={() => onSelectToken(`/${cmd.name}`)}
        >
          {cmd.agent ? <Bot size={14} aria-hidden /> : <Zap size={14} aria-hidden />}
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
