import type { Turn } from './types';
import { clip } from './context/textLimits';

export type AgentMode = 'ask' | 'plan' | 'build';
export type CodePlan = { text: string; approved: boolean };

const marker = '<!-- redchats:plan-ready -->';
const guidance: Record<AgentMode, string> = {
  ask: 'Ask mode is read-only. Explore with project listing, reading, and search. Answer the user with relevant paths and line references. Do not edit or execute commands.',
  plan: 'Plan mode is read-only. Inspect the project and ask focused questions if choices are missing. When ready, write a Markdown plan with steps, file paths, and verification. End only a complete plan with the exact line ' + marker + '. Do not edit files or run commands.',
  build: 'Build mode is active. Implement the most recent user request. Follow the project instructions and report only checks whose results were observed.',
};

export function agentMode(value: unknown): AgentMode {
  return value === 'ask' || value === 'plan' ? value : 'build';
}

export function withMode(turns: Turn[], mode: AgentMode): Turn[] {
  let index = turns.length - 1;
  while (index >= 0 && turns[index].role !== 'user') index--;
  if (index < 0) return turns;
  const input = [...turns];
  const message = turns[index];
  input[index] = { ...message, content: `${message.content}\n\n[Current Redchats session mode]\n${guidance[mode]}` };
  return input;
}

export function completedPlan(reply: Turn) {
  if (reply.calls?.length) return;
  const content = reply.content.trimEnd();
  if (!content.endsWith(`\n${marker}`)) return;
  const text = content.slice(0, -marker.length).trim();
  if (text) return { text: clip(text, 10_000), approved: false } satisfies CodePlan;
}

export function displayPlan(text: string) {
  return text.replaceAll(marker, '').trimEnd();
}
