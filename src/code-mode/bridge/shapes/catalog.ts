// Model catalog types (bridge §Modality catalog schema; B-C1…B-C10,
// B-C13). Exactly one `CodingModel` definition lives here (A-03).
// Tri-state rule: absent = unknown; explicit array without a member =
// unsupported; scalar `true`/`false`/absent are three distinct states
// and no helper collapses them. `LocalCatalogEntry` is rejected/absent
// under D-LOCAL=B (B-C11) and deliberately not defined here.

export type Modality = 'text' | 'image' | 'pdf' | 'audio' | 'video';

export interface CapabilityProvenance {
  source: string;
  verifiedAt: string;
}

/** Per-field provenance keys (G-34); a field absent here has no dated claim. */
export type ProvenanceField =
  | 'tools'
  | 'inputModalities'
  | 'outputModalities'
  | 'limits'
  | 'imageTokens'
  | 'contextWindow'
  | 'maxOutputTokens'
  | 'codingInputTokens'
  | 'pdfHandling'
  | 'reasoningLevels';

export interface ModalityLimits {
  maxImagesPerRequest?: number;
  maxImageBytes?: number;
  maxImageDimensionPx?: number;
  maxPdfPages?: number;
  maxPdfBytes?: number;
  maxAudioSeconds?: number;
  maxVideoSeconds?: number;
  maxVideosPerRequest?: number;
  /** Transport ceiling, client-enforced. */
  maxRequestBytes?: number;
}

export interface ImageTokenAccounting {
  mode:
    | 'fixed'
    | 'patch-formula'
    | 'tile-formula'
    | 'resize-cap'
    | 'processor-configurable'
    | 'unknown';
  patchPx?: number;
  tokensPerTile?: number;
  multiplier?: number;
  baseFee?: number;
  perTileTokens?: number;
  /** Per-detail patch budgets, e.g. high 2500, original 10000, low <=512x512. */
  patchBudgetByDetail?: Partial<Record<string, number>>;
  mediaResolution?: string;
  maxTokensPerImage?: number;
  resizeCapPx?: number;
  resizeCapTokens?: number;
}

export interface PromptCacheInfo {
  mode: 'implicit' | 'explicit' | 'both' | 'unknown';
  minTokens?: number;
  appliesToModalities?: boolean;
}

export interface CodingModel {
  id: string;
  label?: string;
  provider?: string;
  providerLabel?: string;
  description?: string;
  /** Vendor-stated window; semantics may be shared-pool. */
  contextWindow?: number;
  /** Override ceiling, when the backend distinguishes it. */
  maxContextWindow?: number;
  maxOutputTokens?: number;
  /** Smallest-route usable input (set3-06 definition owed by backend). */
  codingInputTokens?: number;
  /** Tri-state; absent = unknown, excluded from defaults. */
  tools?: boolean;
  configured?: boolean;
  unavailableReason?: string;
  /** Tri-state source of truth for input modalities. */
  inputModalities?: Modality[];
  outputModalities?: Modality[];
  toolsWithImageInput?: boolean;
  toolResultImages?: boolean;
  limits?: ModalityLimits;
  imageTokens?: ImageTokenAccounting;
  detailLevels?: string[];
  promptCache?: PromptCacheInfo;
  fallbackRespectsModalities?: boolean;
  provenance?: Partial<Record<ProvenanceField, CapabilityProvenance>>;
  /** Tri-state PDF mode: native reaches the model; extract-only derives text. */
  pdfHandling?: 'native' | 'extract-only' | 'unknown';
  reasoningLevels?: string[];
  defaultReasoningLevel?: string;
  // Derived client-side only (never wire truth):
  vision?: boolean;
  pdf?: boolean;
  audio?: boolean;
  video?: boolean;
  maxImages?: number;
}

export interface CodingCatalog {
  models: CodingModel[];
  /** Account default; resolver input. */
  defaultModelId?: string;
}

/**
 * Catalog cache identity (B-C13, RP-A9): mirrors `api_origin_info`.
 * `origin` is not secret; `accountHash` is a Rust-computed opaque tag,
 * never the raw account id in JS storage.
 */
export interface OriginInfo {
  origin: string;
  source: 'env' | 'default';
  accountHash: string;
}

/** Tri-state capability verdict; `unknown` is a distinct value (B-C10). */
export type CapabilityState = 'supported' | 'unsupported' | 'unknown';

export function capabilityState(value: boolean | undefined): CapabilityState {
  if (value === undefined) return 'unknown';
  return value ? 'supported' : 'unsupported';
}

/**
 * Derived display flags (B-C2), computed client-side from tri-state
 * fields only: a flag is set when the modality list is explicit, and
 * stays `undefined` (unknown) when the list is absent. Never inferred
 * from the model id.
 */
export function deriveModalityFlags(model: CodingModel): {
  vision?: boolean;
  pdf?: boolean;
  audio?: boolean;
  video?: boolean;
  maxImages?: number;
} {
  const has = (modality: Modality): boolean | undefined =>
    model.inputModalities === undefined
      ? undefined
      : model.inputModalities.includes(modality);
  const flags: ReturnType<typeof deriveModalityFlags> = {
    vision: has('image'),
    pdf: has('pdf'),
    audio: has('audio'),
    video: has('video'),
  };
  if (model.limits?.maxImagesPerRequest !== undefined) {
    flags.maxImages = model.limits.maxImagesPerRequest;
  }
  return flags;
}
