import {
  Puzzle,
  BookOpen,
  FileText,
  FolderOpen,
  Globe,
  Image,
  Presentation,
  MessageSquare,
  Mic,
  Settings,
  SlidersHorizontal,
  Table2,
  Upload,
  AudioLines,
} from 'lucide-react';
import type { CreationMode } from '../../../../shared/types';
import type { CommandContext, CommandEntry } from './types';
import { skillCommandName } from './parser';
export function commandCatalog(options: {
  context?: CommandContext;
  onSkills?: () => void;
  onAttach: () => void;
  onDictate: () => void;
  onVoice: () => void;
  setSearch: (value: boolean) => void;
  setMode: (value: CreationMode) => void;
  mode: CreationMode;
  canSearch: boolean;
  canAttach: boolean;
  canDictate: boolean;
  canVoice: boolean;
  canImage: boolean;
}): CommandEntry[] {
  const { context } = options;
  const items: CommandEntry[] = [];
  const action = (
    name: string,
    label: string,
    description: string,
    icon: CommandEntry['icon'],
    choose: () => void,
    keepFocus = true,
  ) =>
    items.push({
      id: `action:${name}`,
      name,
      label,
      description,
      icon,
      group: 'Actions',
      choose,
      keepFocus,
    });
  if (options.canAttach)
    action('attach', 'Add files', 'Attach documents, images or audio', Upload, options.onAttach);
  if (options.canSearch)
    action('search', 'Search the web', 'Include current information and sources', Globe, () => {
      options.setMode('chat');
      options.setSearch(true);
    });
  if (options.canDictate)
    action('dictate', 'Dictate', 'Record and transcribe a message', Mic, options.onDictate, false);
  if (options.canVoice)
    action(
      'voice',
      'Voice conversation',
      'Start a voice conversation',
      AudioLines,
      options.onVoice,
      false,
    );
  if (options.onSkills)
    action(
      'skills',
      'Browse skills',
      'Manage reusable workflows and references',
      BookOpen,
      options.onSkills,
      false,
    );
  if (context) {
    const models = context.models
      .filter((model) => model.configured)
      .map((model): CommandEntry => ({
        id: `model:${model.id}`,
        name: model.id,
        label: model.label,
        description: model.vision ? 'Text and images' : 'Text conversations',
        group: 'Models',
        icon: SlidersHorizontal,
        selected: model.id === context.model,
        choose: () => context.onModel(model.id),
      }));
    if (models.length)
      items.push({
        id: 'action:model',
        name: 'model',
        label: 'Choose model',
        description: 'Change the model for your next message',
        group: 'Actions',
        icon: SlidersHorizontal,
        children: models,
      });
    action(
      'projects',
      'Work in a project',
      'Browse projects and their context',
      FolderOpen,
      context.onProjects,
      false,
    );
    action(
      'settings',
      'Settings',
      'Manage your account and preferences',
      Settings,
      context.onSettings,
      false,
    );
  }
  const format = (
    name: CreationMode,
    label: string,
    description: string,
    icon: CommandEntry['icon'],
  ) =>
    items.push({
      id: `format:${name}`,
      name,
      label,
      description,
      icon,
      group: 'Response formats',
      selected: options.mode === name,
      choose: () => {
        options.setMode(name);
        if (name === 'image') options.setSearch(false);
      },
    });
  format('chat', 'Chat', 'Respond in the conversation', MessageSquare);
  if (context?.canGenerateFiles) {
    format('docx', 'Word document', 'Create a downloadable Word document', FileText);
    format('markdown', 'Markdown document', 'Create a downloadable Markdown file', FileText);
    format('xlsx', 'Excel workbook', 'Create a downloadable spreadsheet', Table2);
    format('pptx', 'PowerPoint presentation', 'Create an editable slide deck', Presentation);
    format('pdf', 'PDF', 'Create a downloadable PDF report', FileText);
    format('website', 'Website ZIP', 'Create downloadable HTML, CSS and JavaScript files', Globe);
  }
  if (options.canImage && !context?.selectedSkills.length)
    format('image', 'Create image', 'Generate an image from your description', Image);
  for (const skill of context?.skills ?? []) {
    if (!skill.enabled) continue;
    const name = skillCommandName(skill.slug);
    items.push({
      id: `skill:${skill.id}`,
      name,
      label: skill.name,
      description: skill.description || 'Use this reusable workflow',
      group: 'Your skills',
      icon: BookOpen,
      selected: context?.selectedSkills.some((selected) => selected.id === skill.id),
      keywords: `skill:${skill.slug}`,
      choose: () => {
        const selected = context?.onSelectSkill(skill) ?? false;
        if (selected && options.mode === 'image') options.setMode('chat');
        return selected;
      },
    });
  }
  if (context?.onPlugins)
    action(
      'plugins',
      'Plugins',
      'Discover and manage workflows and connected tools',
      Puzzle,
      context.onPlugins,
      false,
    );
  for (const plugin of context?.plugins ?? []) {
    items.push({
      id: `plugin:${plugin.id}`,
      name: plugin.slug,
      label: plugin.name,
      description: plugin.description,
      group: 'Plugins',
      icon: Puzzle,
      prefix: `@${plugin.slug} `,
      choose: () => context?.onSelectPlugin?.(plugin.id),
    });
    for (const skill of plugin.skills)
      items.push({
        id: `plugin-skill:${plugin.id}:${skill.name}`,
        name: `${plugin.slug}:${skill.name}`,
        label: skill.name,
        description: skill.description,
        group: plugin.name,
        icon: BookOpen,
        prefix: `/${plugin.slug}:${skill.name} `,
        choose: () => context?.onSelectPlugin?.(plugin.id),
      });
  }
  return items;
}
