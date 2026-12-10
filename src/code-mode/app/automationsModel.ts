// Automations persistence (pure): versioned localStorage blob,
// corrupt-tolerant reads. Storage seam mirrors panes/browserModel.ts
// (localStorage-shaped; tests pass a fake). No scheduler exists —
// runs happen only via the pane's "Run now" while the app is open.
export const AUTOMATIONS_STORAGE_KEY = 'redchats-agent-automations';
export const AUTOMATIONS_STORAGE_VERSION = 1;

/** One automation: a named prompt template plus its real enabled/created fields. */
export interface AutomationItem {
  id: string;
  name: string;
  prompt: string;
  enabled: boolean;
  /** Real creation instant (ISO), shown as its local date label. */
  createdAt: string;
}

/** Minimal localStorage-shaped seam (tests pass a fake). */
export interface AutomationsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultAutomationsStorage(): AutomationsStorage | null {
  try {
    const storage = (globalThis as { localStorage?: AutomationsStorage }).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

const isAutomationItem = (value: unknown): value is AutomationItem => {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' && item.id.length > 0
    && typeof item.name === 'string'
    && typeof item.prompt === 'string'
    && typeof item.enabled === 'boolean'
    && typeof item.createdAt === 'string'
  );
};

/** Parse the stored blob tolerantly: any corruption yields an empty list. */
export function parseAutomations(raw: string | null): AutomationItem[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return [];
    const blob = parsed as Record<string, unknown>;
    if (blob.version !== AUTOMATIONS_STORAGE_VERSION || !Array.isArray(blob.items)) return [];
    return blob.items.filter(isAutomationItem).map((item) => ({ ...item }));
  } catch {
    return [];
  }
}

export function serializeAutomations(items: readonly AutomationItem[]): string {
  return JSON.stringify({ version: AUTOMATIONS_STORAGE_VERSION, items });
}

export function loadAutomations(storage: AutomationsStorage | null = defaultAutomationsStorage()): AutomationItem[] {
  if (storage === null) return [];
  try {
    return parseAutomations(storage.getItem(AUTOMATIONS_STORAGE_KEY) ?? null);
  } catch {
    return [];
  }
}

export function saveAutomations(
  items: readonly AutomationItem[],
  storage: AutomationsStorage | null = defaultAutomationsStorage(),
): void {
  if (storage === null) return;
  try {
    storage.setItem(AUTOMATIONS_STORAGE_KEY, serializeAutomations(items));
  } catch {
    // Storage denied (private mode / quota): state stays in memory for
    // this mount; never a throw up to the pane.
  }
}
