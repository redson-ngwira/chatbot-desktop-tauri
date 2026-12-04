export function appAlias(slug: string) {
  return slug.replace(/^composio-/, '');
}

export function appMentionQuery(draft: string, caret: number) {
  if (caret < 1) return;
  const token = /(^|[\s(])@([a-z\d_-]*)$/i.exec(draft.slice(0, caret));
  if (!token || token[2].length > 64) return;
  const right = /^[a-z\d_-]*/i.exec(draft.slice(caret))?.[0] ?? '';
  // A domain suffix indicates an email or federated address.
  if (/^\.[a-z]/i.test(draft.slice(caret + right.length))) return;
  return { query: token[2], start: caret - token[2].length - 1, end: caret + right.length };
}

export function removeAppMentions(draft: string, slug: string) {
  const aliases = new Set([slug.toLowerCase(), appAlias(slug).toLowerCase()]);
  return draft.replace(
    /(^|[\s(])@([a-z\d_-]+)(?=$|[\s),!?;:]|\.(?![a-z\d]))[ \t]?/gi,
    (raw, boundary: string, name: string) => (aliases.has(name.toLowerCase()) ? boundary : raw),
  );
}
