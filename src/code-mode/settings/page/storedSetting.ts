// Settings persistence: localStorage fast cache + host-written
// settings.json (agent_settings_get/set) so choices survive
// reinstalls and are readable by the Rust turn loop (e.g. the
// explore-subagent model). Outside Tauri only localStorage applies.
// The pure read/write/resolve helpers stay node-testable over a
// two-method storage interface; `useStoredSetting` is the React
// wrapper used by the settings sections.
import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { isTauriEnvironment } from '../../app/tauriEnv.ts';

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

let hostSettingsPromise: Promise<Record<string, unknown> | null> | null = null;

/** Host settings map, fetched once per app run (null outside Tauri). */
function fetchHostSettings(): Promise<Record<string, unknown> | null> {
  if (!isTauriEnvironment()) return Promise.resolve(null);
  hostSettingsPromise ??= invoke<Record<string, unknown>>('agent_settings_get', {})
    .catch(() => null);
  return hostSettingsPromise;
}

export function useStoredSetting<T>(
  id: string,
  fallback: T,
): [T, (next: SettingUpdate<T>) => void] {
  const [value, setValue] = useState<T>(() => readSetting(browserSettingStorage(), id, fallback));
  const hydratedRef = useRef(false);
  const valueRef = useRef(value);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    void fetchHostSettings().then((map) => {
      if (map && id in map) {
        valueRef.current = map[id] as T;
        setValue(map[id] as T);
      }
    });
  }, [id]);
  const update = useCallback(
    (next: SettingUpdate<T>): void => {
      const resolved = resolveSettingValue(valueRef.current, next);
      valueRef.current = resolved;
      setValue(resolved);
      writeSetting(browserSettingStorage(), id, resolved);
      if (isTauriEnvironment()) {
        void invoke('agent_settings_set', { key: id, value: resolved }).catch(() => undefined);
      }
    },
    [id],
  );
  return [value, update];
}
