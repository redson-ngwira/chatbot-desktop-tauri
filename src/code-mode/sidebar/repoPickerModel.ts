// Named-workspace persistence + picker path helpers (pure, node-testable).

export interface NamedWorkspace { name: string; roots: string[] }

const NAMED_KEY = 'redchats.namedWorkspaces.v1';

export function parseNamedWorkspaces(json: string | null): NamedWorkspace[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json) as unknown;
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: NamedWorkspace[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const { name, roots } = entry as { name?: unknown; roots?: unknown };
      if (typeof name !== 'string' || name.trim() === '' || !Array.isArray(roots)) continue;
      const cleanRoots = roots.filter((r): r is string => typeof r === 'string' && r.trim() !== '');
      if (cleanRoots.length === 0 || seen.has(name)) continue;
      seen.add(name);
      out.push({ name: name.trim(), roots: cleanRoots });
    }
    return out;
  } catch {
    return [];
  }
}

export function serializeNamedWorkspaces(list: readonly NamedWorkspace[]): string {
  return JSON.stringify(list);
}

export function loadNamedWorkspaces(): NamedWorkspace[] {
  try {
    return parseNamedWorkspaces(typeof localStorage === 'undefined' ? null : localStorage.getItem(NAMED_KEY));
  } catch {
    return [];
  }
}

export function storeNamedWorkspaces(list: NamedWorkspace[]): void {
  try {
    localStorage.setItem(NAMED_KEY, serializeNamedWorkspaces(list));
  } catch { /* private mode: naming just won't persist */ }
}

export function uniquePaths(...groups: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const group of groups) {
    for (const path of group) {
      if (!seen.has(path)) { seen.add(path); out.push(path); }
    }
  }
  return out;
}

export function displayPath(path: string): string {
  return path.replace(/^\/home\/[^/]+/, '~');
}

export function defaultParent(root: string | null): string {
  if (!root) return '';
  const trimmed = root.replace(/\/+$/, '');
  const idx = trimmed.lastIndexOf('/');
  return idx > 0 ? trimmed.slice(0, idx) : trimmed;
}
