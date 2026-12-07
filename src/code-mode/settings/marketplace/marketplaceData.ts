// Marketplace catalogue fixtures (Cursor screenshots 00_15_41+):
// section titles and "Show N more" totals are verbatim; rows are a
// preview sample of each section. Brand tile hues stand in for logos.
import type { CustomizeItem } from '../customizeData.ts';

export interface MarketplacePlugin {
  id: string;
  name: string;
  description: string;
  publisher: string;
  /** Tile background + letter used in place of a brand logo. */
  hue: string;
  verified?: boolean;
  detail?: {
    description: string;
    mcps: string[];
    skills: Pick<CustomizeItem, 'name' | 'description'>[];
    skillsTotal: number;
  };
}

export interface MarketplaceSection {
  id: string;
  title: string;
  /** Screenshot total including the collapsed tail. */
  total: number;
  plugins: MarketplacePlugin[];
}

const p = (
  id: string,
  name: string,
  description: string,
  publisher: string,
  hue: string,
  extra?: Partial<MarketplacePlugin>,
): MarketplacePlugin => ({ id, name, description, publisher, hue, ...extra });

export const FIGMA_SKILLS: NonNullable<MarketplacePlugin['detail']>['skills'] = [
  { name: 'figma-3d-transforms', description: 'Add or edit 3D transforms — depth, perspective, z-axis rotation, tilt, isometric, and parallax looks that flat 2D rounds out.' },
  { name: 'figma-code-connect', description: 'Creates and maintains Figma Code Connect template files that map Figma components to code snippets. Use when a design system needs code binding.' },
  { name: 'figma-code-workflows', description: 'Use this skill to bring an existing local project, HTML file, or GitHub repo into Figma as code, or to pull GitHub URLs back into a file.' },
  { name: 'figma-create-new-file', description: 'Always use this skill when the user wants to create a new Figma Design, FigJam, or Slides file. You MUST invoke this skill before creating.' },
  { name: 'figma-design-to-code', description: '**MANDATORY prerequisite** — you MUST invoke this skill BEFORE calling the `get_design_context` Figma MCP tool.' },
  { name: 'figma-generate-diagram', description: 'Create editable FigJam diagrams from your code, architecture, or a text brief.' },
  { name: 'figma-implement-motion', description: 'Add motion and interaction detail to components, including easing and timing guidance.' },
  { name: 'figma-swiftui', description: 'Convert Figma designs into SwiftUI views with matching tokens and layout.' },
  { name: 'figma-use', description: 'Use the Figma MCP server to read and write files programmatically through the available tools.' },
  { name: 'figma-workflows', description: 'Guided flows for importing, exporting, and syncing work between code and Figma files.' },
];

export const MARKETPLACE_SECTIONS: MarketplaceSection[] = [
  {
    id: 'featured',
    title: 'Featured',
    total: 9,
    plugins: [
      p('atlassian', 'Atlassian', 'Atlassian plugin for Cursor with MCP and skills for Jira and Confluence', 'Atlassian', '#0052cc', { verified: true }),
      p('datadog', 'Datadog', 'Inspect and query Datadog logs, metrics, traces, and dashboards', 'Datadog', '#632ca6', { verified: true }),
      p('figma', 'Figma', 'Turn designs into code, push UI back to Figma, and create Design, FigJam, and Slides files.', 'Figma', '#1e1e1e', {
        verified: true,
        detail: {
          description: 'Turn designs into code, push UI back to Figma, and create Design, FigJam, and Slides files.',
          mcps: ['Figma'],
          skills: FIGMA_SKILLS,
          skillsTotal: 18,
        },
      }),
      p('google-drive', 'Google Drive', 'Search, read, create, and share files.', 'Google', '#34a853', { verified: true }),
      p('slack', 'Slack', 'Read and send messages across your Slack workspace', 'Slack', '#4a154b'),
      p('linear', 'Linear', 'Create and manage issues, projects, and cycles from your editor', 'Linear', '#5e6ad2'),
      p('notion', 'Notion', 'Search and update your Notion pages from chat', 'Notion', '#111111'),
      p('sentry', 'Sentry', 'Inspect issues and performance events while debugging', 'Sentry', '#362d59'),
    ],
  },
  {
    id: 'ecc',
    title: 'Ecc',
    total: 1,
    plugins: [
      p('ecc', 'ecc', 'Harness-native ECC plugin for engineering teams', 'Ecc', '#555f6b'),
    ],
  },
  {
    id: 'developer-tools',
    title: 'Developer Tools',
    total: 38,
    plugins: [
      p('1password-dev', '1Password Developer Tools', 'Create, import, and manage project secrets without leaving your editor', '1Password', '#1a285f'),
      p('adaption', 'Adaption', 'Datasets and fine-tuning workflows powered by Adaption', 'Adaption', '#222222'),
      p('agentmail', 'AgentMail', 'Give your agent its own email address, separate from yours', 'AgentMail', '#111111'),
      p('algolia', 'Algolia Productivity', 'Connect LLM tools to your Algolia account for search indexing', 'Algolia', '#5468ff'),
      p('docker', 'Docker', 'Build, run, and debug containers from your workspace', 'Docker', '#2496ed'),
      p('github', 'GitHub', 'Work with pull requests, issues, checks, and releases', 'GitHub', '#24292f'),
      p('kubernetes', 'Kubernetes', 'Inspect clusters, workloads, and logs from chat', 'Kubernetes', '#326ce5'),
      p('terraform', 'Terraform', 'Plan and apply infrastructure changes with guardrails', 'HashiCorp', '#7b42bc'),
    ],
  },
  {
    id: 'infrastructure',
    title: 'Infrastructure',
    total: 30,
    plugins: [
      p('appwrite', 'Appwrite', 'The Appwrite plugin for Cursor includes skills and an MCP server for your backend', 'Appwrite', '#f02e65'),
      p('aws-amplify', 'AWS Amplify', 'Build full-stack apps with AWS Amplify Gen 2', 'Amazon Web Services', '#ff9900'),
      p('aws-core', 'AWS Core', 'Build, deploy, and operate applications on AWS', 'Amazon Web Services', '#ff9900'),
      p('aws-deploy', 'AWS Deployments', 'Deploy applications to AWS with architecture guidance', 'Amazon Web Services', '#ff9900'),
      p('azure', 'Microsoft Azure', 'Discover, deploy, and manage Azure resources', 'Microsoft', '#0078d4'),
      p('cloudflare', 'Cloudflare', 'Deploy and debug workers, pages, and DNS from Cursor', 'Cloudflare', '#f38020'),
      p('google-cloud', 'Google Cloud', 'Provision and inspect Google Cloud projects and services', 'Google', '#4285f4'),
      p('vercel', 'Vercel', 'Deploy previews and inspect build logs on Vercel', 'Vercel', '#111111'),
    ],
  },
  {
    id: 'security',
    title: 'Security',
    total: 29,
    plugins: [
      p('aikido', 'Aikido', 'Security scanning for your codebase, cloud, and containers', 'Aikido', '#7c3aed'),
      p('apiiro', 'Apiiro Guardian', 'Apiiro security skills and commands. Prevent risky changes before merge', 'Apiiro', '#555f6b'),
      p('auth0', 'Auth0', 'A single unified Auth0 skill that detects your stack and guides auth setup', 'Auth0', '#eb5424'),
      p('bright', 'Bright Security', 'Bright DAST scanning and remediation automation for web apps', 'Bright', '#34495e'),
      p('snyk', 'Snyk', 'Find and fix vulnerabilities in dependencies and code', 'Snyk', '#4c1d95'),
      p('socket', 'Socket', 'Supply-chain security for your dependencies and packages', 'Socket', '#111111'),
      p('wiz', 'Wiz', 'Cloud security findings and attack-path context in chat', 'Wiz', '#2563eb'),
      p('codeql', 'CodeQL', 'Semantic code analysis queries for security review', 'GitHub', '#24292f'),
    ],
  },
  {
    id: 'agent-skills',
    title: 'Agent Skills & Memory',
    total: 21,
    plugins: [
      p('adapter', 'Adapter', 'Adapter Mind brings your world, and the tools to use it, into Cursor', 'Adapter', '#222222'),
      p('agent-compat', 'Agent Compatibility', 'CLI-backed repo compatibility scans plus agent migration help', 'Compat', '#333333'),
      p('cli-agents', 'CLI for Agents', 'Patterns for designing CLIs that coding agents can drive reliably', 'CLI', '#444444'),
      p('clickhouse-loom', 'ClickHouse Loom', 'Shared long-term memory, document search, and context for agents', 'ClickHouse', '#facc15'),
      p('org-memory', 'Organization Memory', 'Shared team memory that agents can read and update', 'Memory', '#555555'),
      p('team-knowledge', 'Team Knowledge', 'Search runbooks and decisions from your teammates', 'Knowledge', '#666666'),
      p('skill-registry', 'Skill Registry', 'Publish and discover team skills from one registry', 'Registry', '#777777'),
      p('context-engine', 'Context Engine', 'Assemble the right context window for every task', 'Context', '#888888'),
    ],
  },
  {
    id: 'devops',
    title: 'DevOps',
    total: 20,
    plugins: [
      p('bitrise', 'Bitrise', 'Set up and manage mobile CI/CD workflows on Bitrise', 'Bitrise', '#7c3aed'),
      p('browserstack', 'Browserstack', 'BrowserStack integration for Cursor. Test websites across real browsers', 'BrowserStack', '#f85c50'),
      p('buildkite', 'Buildkite', 'Buildkite MCP server and skills for common CI operations', 'Buildkite', '#14b8a6'),
      p('chrome-devtools-agents', 'Chrome Devtools for Agents', 'Help your agent build, debug, and verify your web apps', 'Google', '#4285f4'),
      p('circleci', 'CircleCI', 'Trigger pipelines and inspect failures from chat', 'CircleCI', '#343434'),
      p('jenkins', 'Jenkins', 'Run and monitor Jenkins jobs from your workspace', 'Jenkins', '#d33833'),
      p('gitlab-ci', 'GitLab CI', 'Work with GitLab pipelines, runners, and environments', 'GitLab', '#fc6d26'),
      p('render', 'Render', 'Deploy services and inspect logs on Render', 'Render', '#46e0b0'),
    ],
  },
  {
    id: 'databases',
    title: 'Databases',
    total: 17,
    plugins: [
      p('aws-databases', 'AWS Databases', 'Expert database guidance for the AWS data services', 'Amazon Web Services', '#ff9900'),
      p('azure-cosmos', 'Azure Cosmos DB', 'Access your Azure Cosmos DB accounts and query containers', 'Microsoft', '#0078d4'),
      p('cockroachdb', 'CockroachDB', 'CockroachDB plugin for Cursor — explore schemas and run queries', 'Cockroach Labs', '#6933ff'),
      p('elastic', 'Elastic', 'Elastic skills and documentation — Elasticsearch, Kibana, and agents', 'Elastic', '#00bfb3'),
      p('postgresql', 'PostgreSQL', 'Schema exploration and safe query help for Postgres', 'PostgreSQL', '#4169e1'),
      p('mongodb', 'MongoDB', 'Query and manage MongoDB databases from chat', 'MongoDB', '#47a248'),
      p('redis', 'Redis', 'Inspect keys and debug slow commands in Redis', 'Redis', '#dc382d'),
      p('dynamodb', 'DynamoDB', 'Model tables and query DynamoDB with confidence', 'Amazon Web Services', '#ff9900'),
    ],
  },
];

/** Discover rail: the first three Featured plugins (screenshot cards). */
export const DISCOVER_PLUGINS: MarketplacePlugin[] =
  MARKETPLACE_SECTIONS[0].plugins.slice(0, 3);

/** Case-insensitive name/description filter for one section's rows. */
export function filterPlugins(
  plugins: MarketplacePlugin[],
  query: string,
): MarketplacePlugin[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return plugins;
  return plugins.filter(
    (plugin) =>
      plugin.name.toLowerCase().includes(needle)
      || plugin.description.toLowerCase().includes(needle),
  );
}

/** Rows to render before expanding a section (screenshot shows four). */
export const MARKETPLACE_PAGE_SIZE = 4;

export function visiblePlugins(
  section: MarketplaceSection,
  query: string,
  expanded: boolean,
): MarketplacePlugin[] {
  const filtered = filterPlugins(section.plugins, query);
  if (query.trim() !== '' || expanded) return filtered;
  return filtered.slice(0, MARKETPLACE_PAGE_SIZE);
}

/** Hidden tail count behind a section's "Show N more" footer. */
export function remainingCount(
  section: MarketplaceSection,
  query: string,
  expanded: boolean,
): number {
  if (query.trim() !== '' || expanded) return 0;
  return Math.max(0, section.total - MARKETPLACE_PAGE_SIZE);
}
