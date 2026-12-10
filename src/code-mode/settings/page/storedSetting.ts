// Local persistence for settings choices. This is honest browser
// localStorage state — it survives a reload in this webview but does
// NOT write host/Rust configuration and does not change agent
// behaviour. The adapter is pure over a two-method storage interface
// (node-testable with a fake); `useStoredSetting` is the thin React
// wrapper used by the settings sections.
import { useCallback, useRef, useState } from 'react';

export const SETTINGS_STORAGE_PREFIX = 'redchats.settings.v1.';

export interface SettingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function settingKey(id: string): string {
  return `${SETTINGS_STORAGE_PREFIX}${id}`;
}

/** Read one JSON value; malformed, empty or unavailable storage falls back. */
export function readSetting<T>(storage: SettingStorage | null, id: string, fallback: T): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(settingKey(id));
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    if (value === undefined || value === null) return fallback;
    return value as T;
  } catch {
    return fallback;
  }
}

/** Write one JSON value; private-mode / quota errors keep in-memory state. */
export function writeSetting<T>(storage: SettingStorage | null, id: string, value: T): void {
  if (!storage) return;
  try {
    const encoded = JSON.stringify(value);
    if (typeof encoded === 'string') storage.setItem(settingKey(id), encoded);
  } catch {
    /* storage unavailable or full: the hook state still updates */
  }
}

/** DOM localStorage when present, never thrown into the caller. */
export function browserSettingStorage(): SettingStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Setter argument: a plain value, or an updater from the previous value. */
export type SettingUpdate<T> = T | ((prev: T) => T);

/** Pure resolution of a setter argument against the previous value. */
export function resolveSettingValue<T>(prev: T, next: SettingUpdate<T>): T {
  return typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
}

export function useStoredSetting<T>(
  id: string,
  fallback: T,
): [T, (next: SettingUpdate<T>) => void] {
  const [value, setValue] = useState<T>(() => readSetting(browserSettingStorage(), id, fallback));
  // Mirror of the latest value so updater functions resolve against the
  // newest state (even for back-to-back calls before a re-render) and
  // the storage write stays outside React's state updater.
  const valueRef = useRef(value);
  const update = useCallback(
    (next: SettingUpdate<T>): void => {
      const resolved = resolveSettingValue(valueRef.current, next);
      valueRef.current = resolved;
      setValue(resolved);
      writeSetting(browserSettingStorage(), id, resolved);
    },
    [id],
  );
  return [value, update];
}
