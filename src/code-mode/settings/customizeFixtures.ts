// Customize page section fixtures, sampled from the user's Cursor
// screenshots of 2026-12-08 (00_07_29+): section titles and totals are
// verbatim ("User 78", "Plugins 303", "Show 298 more", ...); only the
// first rows are listed and the counts stand for the collapsed tail.
// UI-first preview content; real catalogs wire in a later wave.
import type { CustomizeItem } from './customizeData.ts';

const item = (name: string, description: string, body?: string): CustomizeItem => ({
  name,
  description,
  body: body ?? description,
});

export interface McpFixture {
  name: string;
  kind: 'Plugin' | 'User';
  status: 'needs-auth' | 'error' | 'connected';
  toolsEnabled?: number;
  signIn?: boolean;
}

export const MCP_NEEDS_ATTENTION: McpFixture[] = [
  { name: 'context7', kind: 'Plugin', status: 'needs-auth', signIn: true },
  { name: 'telegram', kind: 'Plugin', status: 'error' },
];

export const MCP_CONNECTED: McpFixture[] = [
  { name: 'chrome-devtools', kind: 'Plugin', status: 'connected', toolsEnabled: 33 },
  { name: 'Origin', kind: 'User', status: 'connected', toolsEnabled: 36 },
  { name: 'playwright', kind: 'Plugin', status: 'connected', toolsEnabled: 25 },
];

export function mcpStatusLabel(mcp: McpFixture): string {
  if (mcp.status === 'needs-auth') return 'Needs Authentication';
  if (mcp.status === 'error') return 'Error - Show Output';
  return `${mcp.toolsEnabled ?? 0} tools enabled`;
}

export const SKILLS_USER: CustomizeItem[] = [
  item('ask-matt', 'Ask which skill or flow fits your situation. A router over the skills in this repo.'),
  item('benchmark-model', 'Benchmark a model served on MAX with the `max benchmark` command: measure throughput (tokens/sec), latency (TTFT, TPOT, inter-token latency), and GPU utilization.'),
  item('canvas', 'A Codex Canvas is a live React app that the user can open beside the chat. Use a canvas when the agent produces a standalone analytical artifact.'),
  item('captions-overlay', 'Overlay doctrine for the embedded-captions workflow — the caption MODEL (drop / rail / embed) and the rule that captions are a composited overlay.'),
  item('changelog-video', 'Turn a weekly changelog .md into a finished branded changelog video (square 1080, ~45-60s, Annie VO, animated brand background).'),
];

export const SKILLS_PLUGINS: CustomizeItem[] = [
  item('access', 'Manage Telegram channel access — approve pairings, edit allowlists, set DM/group policy. Use when the user asks to manage who can reach the bot.'),
  item('accessibility', 'Design, implement, and audit inclusive digital products using WCAG 2.2 Level AA. Use when building or auditing UI that must be accessible.'),
  item('agent-architecture-audit', 'Full-stack diagnostic for agent and LLM applications. Audits the 12-layer agent stack for wrapper regression, memory, and tool-use failures.'),
  item('agent-eval', 'Head-to-head comparison of coding agents (Claude Code, Aider, Codex, etc.) on custom tasks with pass rate, cost, time, and quality signals.'),
  item('agent-harness-construction', 'Design and optimize AI agent action spaces, tool definitions, and observation formatting for higher completion rates.'),
];

export const SUBAGENTS_PLUGINS: CustomizeItem[] = [
  item('a1ly-architect', 'Accessibility Architect specializing in WCAG 2.2 compliance for Web and Native platforms. Use PROACTIVELY when designing or auditing interfaces.'),
  item('agent-evaluator', 'Evaluates agent output against a 5-axis quality rubric (accuracy, completeness, clarity, actionability, conciseness). Use after a draft needs scoring.'),
  item('architect', 'Software architecture specialist for system design, scalability, and technical decision-making. Use PROACTIVELY when a design needs review.'),
  item('build-error-resolver', 'Build and TypeScript error resolution specialist. Use PROACTIVELY when build fails or type errors occur. Fixes build/type errors directly.'),
  item('chief-of-staff', 'Personal communication chief of staff that triages messages, Slack, LINE, and Messenger. Classifies messages into 4 tiers and drafts replies.'),
];

export const COMMANDS_PLUGINS: CustomizeItem[] = [
  item('cancel-ralph', 'Cancel active Ralph Loop'),
  item('code-review', 'Code review a pull request'),
  item('help', 'Explain Ralph Loop plugin and available commands'),
  item('ralph-loop', 'Start Ralph Loop in current session'),
];

const hook = (event: string, command: string): CustomizeItem => ({
  name: event,
  description: command,
  body: `Runs on the ${event} lifecycle event: ${command}`,
});

export interface HookSection {
  title: string;
  total: number;
  items: CustomizeItem[];
}

export const HOOK_SECTIONS: HookSection[] = [
  {
    title: 'Claude User',
    total: 2,
    items: [
      hook('sessionStart', "'/home/user/.local/bin/jcode' setup-hotkey --notify-cli-launch claude"),
      hook('sessionStart', "bash '/home/user/.claude/hooks/herdr-agent-state.sh' session"),
    ],
  },
  {
    title: 'superpowers',
    total: 1,
    items: [hook('sessionStart', './hooks/run-hook.cmd session-start')],
  },
  {
    title: 'ralph-loop',
    total: 1,
    items: [hook('stop', 'bash "/home/user/.claude/plugins/cache/claude-plugins-official/ralph-loop/1.0.1/hooks/stop-hook.sh"')],
  },
  {
    title: 'ecc',
    total: 21,
    items: Array.from({ length: 5 }, () =>
      hook('preToolUse', 'node -e "const p=require(\'path\');const r=(function(){var p=require(\'path\'),f=require(\'fs\'),o=require(\'os\');var e=process.env.CL…"')),
  },
];

/** Fixture execution-log size shown under Hooks (screenshot 00_07_53). */
export const HOOK_EXECUTION_LOG_TOTAL = 105;

export interface PluginDetailFixture {
  description: string;
  publisher: string;
  version: string;
  imported?: boolean;
  /** Real host path when the DTO provides one. */
  path?: string;
  commands: { name: string; description: string }[];
}

/** Plugin detail pages (screenshot 00_07_00: code-review, verbatim). */
export const PLUGIN_DETAILS: Record<string, PluginDetailFixture> = {
  'code-review': {
    description: 'Automated code review for pull requests using multiple specialized agents with confidence-based scoring',
    publisher: 'Anthropic',
    version: '1.0.1',
    imported: true,
    commands: [{ name: 'code-review', description: 'Code review a pull request' }],
  },
};
