// Composition wiring only (ST-05, ST-07, ST-09, ST-13): one provider
// instance, frozen construction props, reducer + adapter + latch
// assembly, persist-on-change effects, profile-change re-read + reset
// dispatch, no-op unmount (cancel/clear belong to session + Rust,
// never to store teardown). This is the folder's sole React file;
// pane unmount/remount never resets selection or layout because the
// provider — not a pane — owns them.

import { useCallback, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import { PreferenceAdapter, type PreferenceStorage } from './preferenceAdapter.ts';
import {
  assertLiveProfile,
  type KeymapOverrides,
  type LayoutPreference,
} from './preferences.ts';
import type { Banner, ReadinessAction } from './readiness.ts';
import {
  createInitialCodeStoreState,
  codeStoreReducer,
  initialSelectionState,
  type CodeStoreState,
  type PublicCodeStoreAction,
  type SelectionState,
} from './selection.ts';
import { CodeStoreContext, type CodeStoreContextValue } from './useStore.ts';

export interface CodeStoreProviderProps {
  /** Account id supplied by the host (ST-21 sole live profile). */
  profile: string;
  /** Injectable storage edge; defaults to platform localStorage. */
  storage?: PreferenceStorage;
  /** Injectable adapter (takes precedence over storage); frozen at mount. */
  adapter?: PreferenceAdapter;
  initialLayout?: LayoutPreference;
  initialKeymapOverrides?: KeymapOverrides;
  initialSelection?: Partial<SelectionState>;
  initialBanners?: readonly Banner[];
  children: ReactNode;
}

export function CodeStoreProvider(props: CodeStoreProviderProps) {
  const { children, profile } = props;

  const adapterRef = useRef<PreferenceAdapter | null>(null);
  if (adapterRef.current === null) {
    adapterRef.current = props.adapter ?? new PreferenceAdapter(props.storage);
  }
  const adapter = adapterRef.current;

  const [state, dispatch] = useReducer(
    codeStoreReducer,
    props,
    (construction): CodeStoreState => {
      assertLiveProfile(construction.profile);
      return createInitialCodeStoreState({
        profile: construction.profile,
        layout: construction.initialLayout ?? adapter.readLayout(construction.profile).layout,
        keymapOverrides:
          construction.initialKeymapOverrides ??
          adapter.readKeymapOverrides(construction.profile),
        selection: construction.initialSelection,
        banners: construction.initialBanners,
      });
    },
  );

  const prevLayoutRef = useRef(state.layout);
  const prevKeymapRef = useRef(state.keymapOverrides);
  const activeProfileRef = useRef(profile);

  // ST-13 owner (G-46): the one named place that re-reads the new
  // profile and dispatches store/profileReset (which also fires
  // readiness/reset). Declared before the persist effects so the reset
  // layout lands in prevLayoutRef first and is never written back.
  const initialSelection = props.initialSelection;
  useEffect(() => {
    if (activeProfileRef.current === profile) return;
    assertLiveProfile(profile);
    adapter.flush();
    const layout = adapter.readLayout(profile).layout;
    const keymapOverrides = adapter.readKeymapOverrides(profile);
    prevLayoutRef.current = layout;
    prevKeymapRef.current = keymapOverrides;
    activeProfileRef.current = profile;
    dispatch({
      type: 'store/profileReset',
      profile,
      layout,
      keymapOverrides,
      selection: { ...initialSelectionState, ...initialSelection },
    });
  }, [adapter, initialSelection, profile]);

  // Persist-on-change only (ST-04): mount/reads write nothing; the
  // adapter coalesces rapid changes into one pending write (ST-09).
  useEffect(() => {
    if (prevLayoutRef.current === state.layout) return;
    prevLayoutRef.current = state.layout;
    adapter.scheduleLayout(state.profile, state.layout);
  }, [adapter, state.layout, state.profile]);

  useEffect(() => {
    if (prevKeymapRef.current === state.keymapOverrides) return;
    prevKeymapRef.current = state.keymapOverrides;
    adapter.scheduleKeymapOverrides(state.profile, state.keymapOverrides);
  }, [adapter, state.keymapOverrides, state.profile]);

  // ST-09 shutdown seam: unmount cancels/clears nothing and flushes a
  // pending coalesced write exactly once (flush clears its slot).
  useEffect(
    () => () => {
      adapter.flush();
    },
    [adapter],
  );

  const dispatchPublic = useCallback((action: PublicCodeStoreAction) => {
    dispatch(action);
  }, []);
  const dispatchReadiness = useCallback((action: ReadinessAction) => {
    dispatch(action);
  }, []);
  const value = useMemo<CodeStoreContextValue>(
    () => ({ state, dispatch: dispatchPublic, dispatchReadiness }),
    [state, dispatchPublic, dispatchReadiness],
  );

  return <CodeStoreContext.Provider value={value}>{children}</CodeStoreContext.Provider>;
}
