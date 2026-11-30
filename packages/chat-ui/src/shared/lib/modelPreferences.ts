// Only explicit choices are remembered. Opening an old conversation must not
// replace the user's preferred model for their next conversation.
export type ModelPreferences = { selected: string; favorites: string[]; recent: string[] };
const empty = (): ModelPreferences => ({ selected: '', favorites: [], recent: [] });
const key = (userID?: string) => `redchats:models:v1:${userID || 'guest'}`;
export function readModelPreferences(userID?: string): ModelPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(key(userID)) || '{}');
    const list = (items: unknown, limit: number) =>
      Array.isArray(items)
        ? [
            ...new Set(
              items.filter((id): id is string => typeof id === 'string' && id.length <= 512),
            ),
          ].slice(0, limit)
        : [];
    return {
      selected: typeof value.selected === 'string' ? value.selected : '',
      favorites: list(value.favorites, 100),
      recent: list(value.recent, 8),
    };
  } catch {
    return empty();
  }
}
export function writeModelPreferences(
  userID: string | undefined,
  value: ModelPreferences,
): boolean {
  try {
    localStorage.setItem(key(userID), JSON.stringify(value));
    window.dispatchEvent(new Event('redchats:models'));
    return true;
  } catch {
    return false;
  }
}
export function rememberModel(userID: string | undefined, selected: string): boolean {
  const previous = readModelPreferences(userID);
  return writeModelPreferences(userID, {
    ...previous,
    selected,
    recent: selected
      ? [selected, ...previous.recent.filter((id) => id !== selected)].slice(0, 8)
      : previous.recent,
  });
}
