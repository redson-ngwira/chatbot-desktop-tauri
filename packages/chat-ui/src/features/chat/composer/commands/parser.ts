// Only a leading standalone token is a command. Filesystem paths, URLs, code
// fences and //literal text remain untouched. Keep grammar aligned with Go.
export function parseCommand(value: string) {
  if (!value.startsWith('/') || value.startsWith('//')) return;
  const token = /^\/([^ \t\r\n]*)/.exec(value)?.[1] ?? '';
  if (token.length > 70 || !/^(?:skill:)?[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(token)) return;
  const qualified = token.toLowerCase().startsWith('skill:');
  const name = token.toLowerCase().replace(/^skill:/, '');
  if (name.length > 64) return;
  return {
    name,
    qualified,
    end: token.length + 1,
    arguments: value.slice(token.length + 1).replace(/^[\t ]/, ''),
  };
}
export function commandQuery(value: string, caret: number) {
  if (/^\/(?:[ \t\r\n]|$)/.test(value) && caret === 1) return '';
  const command = parseCommand(value);
  if (!command || caret < 1 || caret > command.end) return;
  return value.slice(1, caret).toLowerCase();
}
export const builtinCommands = new Set([
  'search',
  'attach',
  'dictate',
  'voice',
  'model',
  'projects',
  'settings',
  'skills',
  'plugins',
  'chat',
  'docx',
  'xlsx',
  'markdown',
  'pptx',
  'pdf',
  'website',
  'image',
]);
export function skillCommandName(slug: string) {
  return builtinCommands.has(slug) ? `skill:${slug}` : slug;
}
export function filterCommands(entries: CommandEntry[], query: string) {
  const normalized = query.toLocaleLowerCase().trim();
  return entries.filter((entry) =>
    `${entry.name} ${entry.label} ${entry.description} ${entry.keywords ?? ''}`
      .toLocaleLowerCase()
      .includes(normalized),
  );
}
import type { CommandEntry } from './types';
