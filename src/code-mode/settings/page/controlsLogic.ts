// Pure helpers for the settings page controls (node-testable).

/** Stepper math: move by `step` in `dir`, clamped to [min, max]. */
export function stepValue(
  value: number,
  dir: 1 | -1,
  min: number,
  max: number,
  step = 1,
): number {
  const next = value + dir * step;
  return Math.min(max, Math.max(min, next));
}

export interface SettingsNavItem {
  id: string;
  label: string;
  /** Opens outside the app in Cursor (Docs, Cloud Agents). */
  external?: boolean;
}

/** Settings rail entries, in screenshot order (00_13_24+). */
export const SETTINGS_NAV: SettingsNavItem[] = [
  { id: 'general', label: 'General' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'plan-usage', label: 'Plan & Usage' },
  { id: 'agents', label: 'Agents' },
  { id: 'cloud-agents', label: 'Cloud Agents', external: true },
  { id: 'models', label: 'Models' },
  { id: 'voice', label: 'Voice' },
  { id: 'source-control', label: 'Source Control' },
  { id: 'browser-network', label: 'Browser & Network' },
  { id: 'code-intelligence', label: 'Code Intelligence' },
  { id: 'beta', label: 'Beta' },
  { id: 'docs', label: 'Docs', external: true },
];

/** Case-insensitive label filter for the settings rail search box. */
export function filterSettingsNav(query: string): SettingsNavItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return SETTINGS_NAV;
  return SETTINGS_NAV.filter((item) => item.label.toLowerCase().includes(needle));
}

export function settingsTitle(id: string): string {
  return SETTINGS_NAV.find((item) => item.id === id)?.label ?? 'Settings';
}
