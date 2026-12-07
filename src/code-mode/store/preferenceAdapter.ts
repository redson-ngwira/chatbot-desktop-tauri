// Keyed persistence edge (ST-02, ST-04, ST-09, ST-16, ST-22): the only
// file in this folder that touches storage. Both preference records
// (frozen layout, keymapOverrides) live behind profile-tagged keys
// owned here; a write for profile B bases on B's freshly-read record
// and touches only B's key — one profile's layout can never land in
// another profile's key.
//
// Shutdown semantics (ST-09/G-48), coalesced-immediate: exactly one
// pending slot per preference record; a change schedules one immediate
// (microtask) write, a further change before it lands coalesces into
// that same pending write, and flush() writes a pending change exactly
// once — never zero when pending, never two. Reading never writes
// (ST-04 lazy materialization); storage denial reads as defaults and
// writes report false, without ever throwing.

import {
  DEFAULT_LAYOUT,
  layoutKeyForProfile,
  keymapKeyForProfile,
  parseKeymapOverridesJson,
  parseLayoutJson,
  serializeKeymapOverrides,
  serializeLayout,
  validateKeymapOverrides,
  type KeymapOverrides,
  type LayoutPreference,
  type UnknownLayoutFields,
} from './preferences.ts';

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LayoutReadResult {
  layout: LayoutPreference;
  unknownFields: Record<string, unknown>;
  found: boolean;
  storageDenied: boolean;
}

function defaultStorage(): PreferenceStorage | null {
  try {
    const storage = (globalThis as { localStorage?: PreferenceStorage }).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

function deniedLayoutRead(): LayoutReadResult {
  return { layout: { ...DEFAULT_LAYOUT }, unknownFields: {}, found: false, storageDenied: true };
}

interface PendingLayout {
  profile: string;
  layout: LayoutPreference;
}

interface PendingKeymap {
  profile: string;
  overrides: KeymapOverrides;
}

export class PreferenceAdapter {
  private readonly storage: PreferenceStorage | null;
  private pendingLayout: PendingLayout | null = null;
  private pendingKeymap: PendingKeymap | null = null;
  private flushQueued = false;

  /** Pass no argument for the platform storage; null forces denial mode. */
  constructor(storage?: PreferenceStorage | null) {
    this.storage = storage === undefined ? defaultStorage() : storage;
  }

  private readRaw(key: string): string | null | undefined {
    if (this.storage === null) return undefined;
    try {
      return this.storage.getItem(key);
    } catch {
      return undefined;
    }
  }

  readLayout(profile: string): LayoutReadResult {
    const text = this.readRaw(layoutKeyForProfile(profile));
    if (text === undefined) return deniedLayoutRead();
    if (text === null) {
      return { layout: { ...DEFAULT_LAYOUT }, unknownFields: {}, found: false, storageDenied: false };
    }
    return { ...parseLayoutJson(text), found: true, storageDenied: false };
  }

  /**
   * Immediate write. Bases on a freshly-read record for this profile so
   * stored unknown fields (and only this profile's) survive the write.
   */
  writeLayout(
    profile: string,
    layout: LayoutPreference,
    unknownFields?: UnknownLayoutFields,
  ): boolean {
    if (this.storage === null) return false;
    const key = layoutKeyForProfile(profile);
    const freshText = this.readRaw(key);
    const freshUnknowns =
      freshText === undefined || freshText === null ? {} : parseLayoutJson(freshText).unknownFields;
    try {
      this.storage.setItem(key, serializeLayout(layout, { ...freshUnknowns, ...unknownFields }));
      return true;
    } catch {
      return false;
    }
  }

  /** Schedule a coalesced write; lands on the next microtask or flush(). */
  scheduleLayout(profile: string, layout: LayoutPreference): void {
    layoutKeyForProfile(profile);
    this.pendingLayout = { profile, layout: { ...layout } };
    this.queueFlush();
  }

  readKeymapOverrides(profile: string): KeymapOverrides {
    const text = this.readRaw(keymapKeyForProfile(profile));
    if (text === undefined || text === null) return {};
    return parseKeymapOverridesJson(text);
  }

  writeKeymapOverrides(profile: string, overrides: KeymapOverrides): boolean {
    if (this.storage === null) return false;
    try {
      this.storage.setItem(
        keymapKeyForProfile(profile),
        serializeKeymapOverrides(overrides),
      );
      return true;
    } catch {
      return false;
    }
  }

  scheduleKeymapOverrides(profile: string, overrides: KeymapOverrides): void {
    this.pendingKeymap = { profile, overrides: validateKeymapOverrides(overrides).overrides };
    this.queueFlush();
  }

  hasPending(): boolean {
    return this.pendingLayout !== null || this.pendingKeymap !== null;
  }

  /** Write each pending record exactly once; a second flush writes nothing. */
  flush(): boolean {
    const layout = this.pendingLayout;
    const keymap = this.pendingKeymap;
    this.pendingLayout = null;
    this.pendingKeymap = null;
    let ok = true;
    if (layout !== null) ok = this.writeLayout(layout.profile, layout.layout) && ok;
    if (keymap !== null) ok = this.writeKeymapOverrides(keymap.profile, keymap.overrides) && ok;
    return ok;
  }

  private queueFlush(): void {
    if (this.flushQueued) return;
    this.flushQueued = true;
    queueMicrotask(() => {
      this.flushQueued = false;
      this.flush();
    });
  }
}

export function createPreferenceAdapter(
  storage?: PreferenceStorage | null,
): PreferenceAdapter {
  return new PreferenceAdapter(storage);
}
