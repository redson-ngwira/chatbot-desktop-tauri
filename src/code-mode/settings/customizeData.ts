// Customize page fixtures + pure derivations.
// The Rules list mirrors screenshot 22_55_47 exactly (User 15, in order).
// Other tabs carry small fixtures so every pill tab renders honestly as
// preview content; the coordinator wires real catalogs in a later wave.
// Component meanings follow Cursor's Customize docs (Plugins bundle
// rules/skills/subagents/commands/MCP servers/hooks; Skills are SKILL.md
// capabilities; Subagents are delegated assistants with their own
// context; Hooks are lifecycle scripts).

export type CustomizeTab =
  | 'Plugins' | 'MCPs' | 'Skills' | 'Subagents' | 'Rules' | 'Commands' | 'Hooks';

export const CUSTOMIZE_TABS: CustomizeTab[] = [
  'Plugins', 'MCPs', 'Skills', 'Subagents', 'Rules', 'Commands', 'Hooks',
];

export interface CustomizeItem {
  name: string;
  description: string;
  body: string;
}

const RULE_NAMES = [
  'accessibility',
  'agents',
  'code-review',
  'coding-style',
  'design-quality',
  'development-workflow',
  'fastapi',
  'git-workflow',
  'hooks',
  'patterns',
  'performance',
  'production-readiness',
  'README',
  'security',
  'testing',
] as const;

const RULE_DESCRIPTIONS: Record<string, string> = {
  accessibility: 'Make interactive surfaces keyboard-first and screen-reader friendly.',
  agents: 'How Agent should plan, delegate, and hand work between sessions.',
  'code-review': 'Review changes for correctness, clarity, and missing tests before merge.',
  'coding-style': 'Naming, formatting, and structure conventions for this codebase.',
  'design-quality': 'Visual and interaction quality bar for UI work.',
  'development-workflow': 'The branch, test, and verify loop to follow when shipping changes.',
  fastapi: 'FastAPI service conventions: routing, schemas, and error shapes.',
  'git-workflow': 'Commit and branch practices; never rewrite shared history without asking.',
  hooks: 'Lifecycle hooks that observe or control the agent loop.',
  patterns: 'Reusable structural patterns preferred over one-off inventions.',
  performance: 'Performance budgets and hot-path rules for latency-sensitive code.',
  'production-readiness': 'Checks a change must pass before it is described as done.',
  README: 'Project overview and the commands a newcomer needs first.',
  security: 'Handling secrets, inputs, and untrusted data.',
  testing: 'Test-first workflow and what counts as a meaningful test.',
};

function ruleItem(name: string): CustomizeItem {
  return {
    name,
    description: RULE_DESCRIPTIONS[name] ?? `Instructions for ${name}.`,
    body: `Apply the ${name} rule when this area is relevant to the task. Keep changes small, verify with the nearest test, and report what was actually checked.`,
  };
}

export const CUSTOMIZE_FIXTURES: Record<CustomizeTab, CustomizeItem[]> = {
  Plugins: [
    {
      name: 'team-starter',
      description: 'Distributable bundle of rules, skills, subagents, commands, MCP servers, and hooks.',
      body: 'Starter bundle for a new team workspace. Components can also be added individually from the other tabs.',
    },
    {
      name: 'design-review-pack',
      description: 'Design-quality rule, code-review skill, and review command packaged together.',
      body: 'Installs the design and review components used by the UI workflow.',
    },
    {
      name: 'code-review',
      description: 'Automated code review for pull requests using multiple specialized agents with confidence-based scoring.',
      body: 'Reviews a pull request with multiple specialized agents and confidence-based scoring.',
    },
  ],
  MCPs: [
    {
      name: 'figma',
      description: 'MCP server for reading designs and design tokens.',
      body: 'Connects Figma files so Agent can match layouts against the design source.',
    },
    {
      name: 'github',
      description: 'MCP server for pull-request and issue context.',
      body: 'Lets Agent inspect repositories, reviews, and checks through GitHub.',
    },
  ],
  Skills: [
    {
      name: 'plan-implementation',
      description: 'Specialized capability Agent loads when asked to implement a written plan.',
      body: 'Turn a plan into small verified steps, one at a time, without widening scope.',
    },
    {
      name: 'test-generation',
      description: 'Generates focused tests from the behaviour a change claims to add.',
      body: 'Write the failing test first, then the smallest change that passes it.',
    },
  ],
  Subagents: [
    {
      name: 'gama',
      description: 'Describe when Agent should delegate to this subagent.',
      body: 'You are a specialized subagent. Describe its role and how it should respond.',
    },
    {
      name: 'explore',
      description: 'Fast read-only exploration of a repository for the parent agent.',
      body: 'You explore code without editing it, and report back file paths and findings.',
    },
  ],
  Rules: RULE_NAMES.map(ruleItem),
  Commands: [
    {
      name: 'review-pr',
      description: 'Reusable workflow triggered with / in the agent input.',
      body: 'Review the current pull request against the production-readiness rule.',
    },
    {
      name: 'ship',
      description: 'Branch, test, commit, and open a pull request as one command.',
      body: 'Run the development-workflow checks, then prepare the change for review.',
    },
  ],
  Hooks: [
    {
      name: 'before-submit-check',
      description: 'Runs before Agent submits work, at a specific lifecycle event.',
      body: 'Blocks submission when the nearest checks have not passed.',
    },
  ],
};

/** Case-insensitive name/description filter for the Customize list. */
export function filterCustomizeItems(items: CustomizeItem[], query: string): CustomizeItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return items;
  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(needle)
      || item.description.toLowerCase().includes(needle),
  );
}

// ---- sectioned lists (screenshots 00_07_29+: User/Plugins groups with
// totals and collapsed tails). MCPs render from customizeFixtures
// instead, so sectionsForTab('MCPs') is empty by design. ----

import {
  COMMANDS_PLUGINS, HOOK_SECTIONS, SKILLS_PLUGINS, SKILLS_USER, SUBAGENTS_PLUGINS,
} from './customizeFixtures.ts';

export type CustomizeScope = 'All' | 'User' | 'Plugins';

export interface ItemSection {
  id: string;
  title: string;
  /** Fixture total including the collapsed tail (may exceed items). */
  total: number;
  items: CustomizeItem[];
  /** Section head shows the "+ New" button (User sections in Cursor). */
  showNew: boolean;
}

export function sectionsForTab(tab: CustomizeTab): ItemSection[] {
  switch (tab) {
    case 'Plugins':
      return [{ id: 'plugins-user', title: 'User', total: CUSTOMIZE_FIXTURES.Plugins.length, items: CUSTOMIZE_FIXTURES.Plugins, showNew: true }];
    case 'MCPs':
      return [];
    case 'Skills':
      return [
        { id: 'skills-user', title: 'User', total: 78, items: SKILLS_USER, showNew: true },
        { id: 'skills-plugins', title: 'Plugins', total: 303, items: SKILLS_PLUGINS, showNew: false },
      ];
    case 'Subagents':
      return [
        { id: 'subagents-user', title: 'User', total: 1, items: CUSTOMIZE_FIXTURES.Subagents.slice(0, 1), showNew: true },
        { id: 'subagents-plugins', title: 'Plugins', total: 68, items: SUBAGENTS_PLUGINS, showNew: false },
      ];
    case 'Rules':
      return [{ id: 'rules-user', title: 'User', total: CUSTOMIZE_FIXTURES.Rules.length, items: CUSTOMIZE_FIXTURES.Rules, showNew: true }];
    case 'Commands':
      return [
        { id: 'commands-user', title: 'User', total: 0, items: [], showNew: true },
        { id: 'commands-plugins', title: 'Plugins', total: COMMANDS_PLUGINS.length, items: COMMANDS_PLUGINS, showNew: false },
      ];
    case 'Hooks':
      return HOOK_SECTIONS.map((s, i) => ({
        id: `hooks-${i}`,
        title: s.title,
        total: s.total,
        items: s.items,
        showNew: false,
      }));
    default:
      return [];
  }
}

/** Scope pill filter: All shows every section; User/Plugins narrow to theirs. */
export function sectionMatchesScope(section: ItemSection, scope: CustomizeScope): boolean {
  if (scope === 'All') return true;
  if (scope === 'User') return section.title === 'User' || section.title === 'Claude User';
  return section.title === 'Plugins';
}

/** Rows hidden behind a section's "Show N more" footer. */
export function collapsedCount(section: ItemSection, shown: number): number {
  return Math.max(0, section.total - shown);
}

/** The selected item if still visible, otherwise the first visible item. */
export function pickCustomizeItem(items: CustomizeItem[], selectedName: string | null): CustomizeItem | null {
  if (items.length === 0) return null;
  return items.find((item) => item.name === selectedName) ?? items[0];
}

/** Next free "untitled" name (untitled, untitled-2, ...) for the New button. */
export function nextUntitledName(items: CustomizeItem[]): string {
  const names = new Set(items.map((item) => item.name));
  if (!names.has('untitled')) return 'untitled';
  let suffix = 2;
  while (names.has(`untitled-${suffix}`)) suffix += 1;
  return `untitled-${suffix}`;
}

export function makeUntitledItem(name: string): CustomizeItem {
  return {
    name,
    description: 'Describe when Agent should use this.',
    body: 'Describe its role, instructions, and how it should respond.',
  };
}
