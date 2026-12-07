// One pure coding-model resolver (session spec D6, M7-2/M7-3a/M7-6):
// saved task model -> account default (tool-capable) -> locally-selected
// default (tool-capable) -> first tool-capable entry in server order.
// Server order is never re-sorted. Tri-state honesty: `tools === undefined`
// is unknown and is excluded from defaults/fallbacks (M7-3a).
//
// THE unavailable-saved-model decision (deliberate, made once here):
// **heal-with-notice**. When the saved id is missing from the catalog,
// carries an `unavailableReason`, or is not positively tool-capable
// (`tools !== true`, unknown included), the resolver reports
// `savedUnavailable: true` with a notice and falls through to the
// precedence chain; the healed id is persisted only on send (send.ts),
// never by this pure function. No hard-coded preferred model id exists.
import {
  capabilityState,
  type CodingCatalog,
  type CodingModel,
} from '../../bridge/shapes/catalog.ts';

export type ResolveSource =
  | 'saved'
  | 'accountDefault'
  | 'locallySelected'
  | 'firstToolCapable'
  | 'none';

export interface ResolveCodingModelOptions {
  /** Account-only under D-LOCAL=B; accepted for signature parity, never branches. */
  profile?: string;
  /** Account default id (bridge catalog `defaultModelId` when omitted). */
  accountDefaultId?: string;
  /** Persisted locally-selected default id, when one exists. */
  locallySelectedId?: string;
}

export interface ResolveCodingModelResult {
  effectiveId: string | null;
  effective?: CodingModel;
  source: ResolveSource;
  /** True when a non-empty saved id could not be honoured. */
  savedUnavailable: boolean;
  /** Explicit why, for traces/notices (message-only, no secrets). */
  reason: string;
  /** User-facing notice when a replacement happened; undefined otherwise. */
  notice?: string;
}

/** Positively tool-capable: explicit `true` and no unavailable reason. */
export function isToolCapable(model: CodingModel | undefined): boolean {
  return (
    model !== undefined &&
    capabilityState(model.tools) === 'supported' &&
    model.unavailableReason === undefined
  );
}

/** Whether ANY model in the catalog carries a tools flag at all. The
 *  live backend catalog (B-CAT still open) supplies none, so every
 *  model reads unknown — a catalog-wide absence, not per-model data. */
export function catalogHasToolFlags(catalog: CodingCatalog | null | undefined): boolean {
  return catalog?.models.some((m) => m.tools !== undefined) ?? false;
}

/** Send-usable: positively tool-capable, OR tools-unknown in a catalog
 *  that carries no flags anywhere (assumed capable, reason recorded by
 *  callers). Explicit `false` never passes. */
export function isUsableForSend(
  model: CodingModel | undefined,
  catalog: CodingCatalog | null | undefined,
): boolean {
  if (model === undefined || model.unavailableReason !== undefined) return false;
  if (isToolCapable(model)) return true;
  return capabilityState(model.tools) === 'unknown' && !catalogHasToolFlags(catalog);
}

export function findModel(
  catalog: CodingCatalog | null | undefined,
  id: string | null | undefined,
): CodingModel | undefined {
  if (catalog === null || catalog === undefined || id === null || id === undefined || id === '') {
    return undefined;
  }
  return catalog.models.find((model) => model.id === id);
}

/** M7-3a picker label: unknown tools are labelled, never silently capable. */
export function toolsLabel(model: CodingModel): string {
  const state = capabilityState(model.tools);
  if (state === 'unknown') return '(tools unknown)';
  return state === 'supported' ? 'tools' : 'no tools';
}

export interface ModelAvailability {
  toolsLabel: string;
  unavailableReason?: string;
}

/** Picker-honesty facts (C6-6/MC-6 data half; rendering is shell-owned). */
export function describeModelAvailability(model: CodingModel): ModelAvailability {
  const facts: ModelAvailability = { toolsLabel: toolsLabel(model) };
  if (model.unavailableReason !== undefined) facts.unavailableReason = model.unavailableReason;
  return facts;
}

function healed(
  catalog: CodingCatalog,
  savedId: string,
  opts: ResolveCodingModelOptions,
  why: string,
): ResolveCodingModelResult {
  const fallback = (id: string | undefined, source: ResolveSource, label: string) => {
    const model = findModel(catalog, id);
    if (isUsableForSend(model, catalog)) {
      return {
        effectiveId: model!.id,
        effective: model,
        source,
        savedUnavailable: true,
        reason: `saved model unavailable (${why}); using ${label}`,
        notice: `Your saved model "${savedId}" is unavailable. Using "${model!.label ?? model!.id}" instead.`,
      } satisfies ResolveCodingModelResult;
    }
    return null;
  };
  const accountId = opts.accountDefaultId ?? catalog.defaultModelId;
  return (
    fallback(accountId, 'accountDefault', 'the account default') ??
    fallback(opts.locallySelectedId, 'locallySelected', 'your selected default') ??
    (() => {
      const first = catalog.models.find((model) => isUsableForSend(model, catalog));
      if (first !== undefined) {
        return {
          effectiveId: first.id,
          effective: first,
          source: 'firstToolCapable' as const,
          savedUnavailable: true,
          reason: `saved model unavailable (${why}); using first tool-capable model`,
          notice: `Your saved model "${savedId}" is unavailable. Using "${first.label ?? first.id}" instead.`,
        } satisfies ResolveCodingModelResult;
      }
      return {
        effectiveId: null,
        source: 'none' as const,
        savedUnavailable: true,
        reason: `saved model unavailable (${why}); no tool-capable model in catalog`,
        notice: `Your saved model "${savedId}" is unavailable and no tool-capable model is available.`,
      } satisfies ResolveCodingModelResult;
    })()
  );
}

/**
 * Resolve the effective coding model for a task (M7-2/M7-6). Pure:
 * reads no storage, mints nothing, persists nothing.
 */
export function resolveCodingModel(
  catalog: CodingCatalog | null | undefined,
  savedId: string | null | undefined,
  opts: ResolveCodingModelOptions = {},
): ResolveCodingModelResult {
  if (catalog === null || catalog === undefined || catalog.models.length === 0) {
    const hasSaved = savedId !== null && savedId !== undefined && savedId !== '';
    return {
      effectiveId: null,
      source: 'none',
      savedUnavailable: hasSaved,
      reason: 'catalog is empty or unavailable',
      ...(hasSaved
        ? { notice: `Your saved model "${savedId}" is unavailable because the model catalog could not be loaded.` }
        : {}),
    };
  }
  if (savedId !== null && savedId !== undefined && savedId !== '') {
    const saved = findModel(catalog, savedId);
    if (saved !== undefined && isUsableForSend(saved, catalog)) {
      return {
        effectiveId: saved.id,
        effective: saved,
        source: 'saved',
        savedUnavailable: false,
        reason: capabilityState(saved.tools) === 'supported'
          ? 'saved task model is tool-capable'
          : 'saved task model assumed tool-capable (catalog carries no tool flags)',
      };
    }
    const why =
      saved === undefined
        ? 'not in catalog'
        : saved.unavailableReason !== undefined
          ? 'marked unavailable by the backend'
          : capabilityState(saved.tools) === 'unknown'
            ? 'tools unknown'
            : 'not tool-capable';
    return healed(catalog, savedId, opts, why);
  }
  const accountId = opts.accountDefaultId ?? catalog.defaultModelId;
  const account = findModel(catalog, accountId);
  if (isUsableForSend(account, catalog)) {
    return {
      effectiveId: account!.id,
      effective: account,
      source: 'accountDefault',
      savedUnavailable: false,
      reason: 'account default is tool-capable',
    };
  }
  const local = findModel(catalog, opts.locallySelectedId);
  if (isUsableForSend(local, catalog)) {
    return {
      effectiveId: local!.id,
      effective: local,
      source: 'locallySelected',
      savedUnavailable: false,
      reason: 'locally-selected default is tool-capable',
    };
  }
  const first = catalog.models.find((model) => isUsableForSend(model, catalog));
  if (first !== undefined) {
    return {
      effectiveId: first.id,
      effective: first,
      source: 'firstToolCapable',
      savedUnavailable: false,
      reason: 'first tool-capable entry in server order',
    };
  }
  return {
    effectiveId: null,
    source: 'none',
    savedUnavailable: false,
    reason: 'no tool-capable model in catalog',
  };
}
