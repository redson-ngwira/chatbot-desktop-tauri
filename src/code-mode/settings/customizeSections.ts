// Customize section derivations over real folder listings
// (split from customizeData.ts for the size ratchet).

import {
  ruleItemsFromSources, skillItem,
  type CustomizeItem, type CustomizeTab, type ItemSection,
} from './customizeData.ts';

interface FolderRows {
  agents?: readonly CustomizeItem[];
  commands?: readonly CustomizeItem[];
  rules?: readonly CustomizeItem[];
  hooks?: readonly CustomizeItem[];
  plugins?: readonly CustomizeItem[];
}

function scopedSections(
  idPrefix: string,
  items: readonly (CustomizeItem & { scope?: string })[],
): ItemSection[] {
  const groups: Record<string, CustomizeItem[]> = { User: [], Project: [] };
  for (const item of items) {
    const title = item.scope === 'project' ? 'Project' : 'User';
    groups[title].push(item);
  }
  return (['User', 'Project'] as const)
    .filter((title) => groups[title].length > 0)
    .map((title) => ({
      id: `${idPrefix}-${title.toLowerCase()}`,
      title,
      total: groups[title].length,
      items: groups[title],
      showNew: false,
    }));
}

/** Sections for one tab from the fetched context; totals are computed. */
export function sectionsFromContext(
  tab: CustomizeTab,
  context: {
    skills: readonly { name: string; description: string; path?: string; scope?: string }[];
    sources: readonly { path: string; text: string }[];
    agents?: readonly { name: string; description: string }[];
    customize?: {
      agents?: readonly (CustomizeItem & { scope?: string })[];
      commands?: readonly (CustomizeItem & { scope?: string })[];
      rules?: readonly (CustomizeItem & { scope?: string })[];
      hooks?: readonly (CustomizeItem & { scope?: string })[];
      plugins?: readonly (CustomizeItem & { scope?: string })[];
      plans?: readonly (CustomizeItem & { scope?: string })[];
      mcpNames?: readonly string[];
    };
  },
): ItemSection[] {
  const folder: FolderRows = context.customize ?? {};
  switch (tab) {
    case 'Plugins': {
      const items = folder.plugins ?? [];
      if (items.length === 0) return [];
      return [{ id: 'plugins-local', title: 'Plugins', total: items.length, items: [...items], showNew: false }];
    }
    case 'MCPs':
      return [];
    case 'Skills': {
      const items = context.skills.map((s) => ({ ...skillItem(s), scope: s.scope }));
      const hasScopes = items.some((i) => i.scope === 'user' || i.scope === 'project');
      const hasBoth = items.some((i) => i.scope === 'user') && items.some((i) => i.scope === 'project');
      if (hasScopes && hasBoth) return scopedSections('skills', items);
      const plain = context.skills.map(skillItem);
      return [{ id: 'skills-user', title: 'User', total: plain.length, items: plain, showNew: false }];
    }
    case 'Subagents': {
      if (folder.agents && folder.agents.length > 0) return scopedSections('subagents', folder.agents);
      const items = (context.agents ?? []).map((a) => ({ name: a.name, description: a.description, body: a.description }));
      return items.length ? [{ id: 'subagents-user', title: 'User', total: items.length, items, showNew: false }] : [];
    }
    case 'Rules': {
      const sourceItems = ruleItemsFromSources(context.sources);
      const folderRules = folder.rules ?? [];
      const sections = scopedSections('rules', folderRules);
      sections.push({
        id: 'rules-sources',
        title: folderRules.length > 0 ? 'Project instructions' : 'User',
        total: sourceItems.length,
        items: sourceItems,
        showNew: false,
      });
      return sections;
    }
    case 'Commands':
      return folder.commands && folder.commands.length > 0 ? scopedSections('commands', folder.commands) : [];
    case 'Hooks':
      return folder.hooks && folder.hooks.length > 0 ? scopedSections('hooks', folder.hooks) : [];
    default:
      return [];
  }
}
