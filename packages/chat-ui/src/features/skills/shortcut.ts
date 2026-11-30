export function shortcutFromName(name: string) {
  const normalized = name
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase();
  const ascii = normalized
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
  if (ascii || !name.trim()) return ascii;
  // Keep names written in other scripts usable without asking for a second name.
  const suffix = Array.from(normalized.trim(), (letter) => letter.codePointAt(0)!.toString(36));
  return `skill-${suffix.join('-')}`.slice(0, 64).replace(/-+$/, '');
}
