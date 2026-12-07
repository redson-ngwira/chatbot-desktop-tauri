// Typed artifact registry (A-01/A-19, F12-T1): the CLOSED union
// `diff-bundle | plan | check | browser-inspection | pr-handoff |
// todo-snapshot | walkthrough | media` — no job/subagent variants.
// Unknown kinds/statuses persist their RAW payload, render a
// labelled generic card, and are never coerced to a nearest known
// value and never dropped (G-62). Renderer dispatch in
// ArtifactCard.tsx keys off `ARTIFACT_RENDERERS` here.
//
// Payload types consume landed seams without redefining them:
// RecordView-shaped bundle files (bundleModel), EvidenceInput/
// EvidenceView (verification EvidenceRefs), InspectReport +
// PullRequestContext (bridge shapes), TaskPlan-shaped plan text
// (session record/schema: text/version), TodoSnapshot (todoModel).

import type { InspectReport } from '../bridge/shapes/preview.ts';
import type { PullRequestContext } from '../bridge/shapes/versioning.ts';
import type { EvidenceInput, EvidenceView } from '../verification/EvidenceRefs.ts';
import type { BundleFileRef } from './bundleModel.ts';
import type { EvidenceMediaRef, MediaRef } from './mediaModel.ts';
import type { PlanState } from './planModel.ts';
import type { TodoSnapshot } from './todoModel.ts';
import type { WalkthroughPayload } from './walkthroughModel.ts';

export const ARTIFACT_KINDS = [
  'diff-bundle', 'plan', 'check', 'browser-inspection',
  'pr-handoff', 'todo-snapshot', 'walkthrough', 'media',
] as const;

export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export const ARTIFACT_KIND_LABELS: Record<ArtifactKind, string> = {
  'diff-bundle': 'Diff bundle',
  plan: 'Plan',
  check: 'Check',
  'browser-inspection': 'Browser inspection',
  'pr-handoff': 'PR handoff',
  'todo-snapshot': 'Todo snapshot',
  walkthrough: 'Walkthrough',
  media: 'Media',
};

/** Renderer component name per kind (dispatch table; ArtifactCard wires them). */
export const ARTIFACT_RENDERERS: Record<ArtifactKind, string> = {
  'diff-bundle': 'DiffBundleArtifact',
  plan: 'PlanArtifact',
  check: 'CheckArtifact',
  'browser-inspection': 'BrowserInspectionArtifact',
  'pr-handoff': 'PrHandoffArtifact',
  'todo-snapshot': 'TodoStrip',
  walkthrough: 'WalkthroughArtifact',
  media: 'MediaArtifact',
};

// --- A-13/A-20 versioning regimes (all three named) --------------------

export type VersionRegime = 'message' | 'workspace' | 'url';

export const VERSION_REGIME_WORDING: Record<VersionRegime, string> = {
  message: 'versions with the message',
  workspace: 'versions with git/the journal',
  url: 'versions with the URL',
};

/** Full standalone sentence fragment for a card's versioning label. */
export function versionRegimeWording(regime: VersionRegime): string {
  return `This artifact ${VERSION_REGIME_WORDING[regime]}.`;
}

const REGIMES = new Set<string>(['message', 'workspace', 'url']);

export function isVersionRegime(value: unknown): value is VersionRegime {
  return typeof value === 'string' && REGIMES.has(value);
}

/** Default regime per kind when a ref does not state one (media source wins in MediaArtifact). */
export function defaultVersionRegimeForKind(kind: string): VersionRegime | null {
  switch (kind) {
    case 'diff-bundle': case 'plan': case 'check': case 'browser-inspection':
    case 'pr-handoff': case 'todo-snapshot': case 'walkthrough':
      return 'workspace';
    case 'media': return 'message';
    default: return null;
  }
}

// --- Payloads (one per closed kind) ------------------------------------

export interface DiffBundlePayload {
  files: readonly BundleFileRef[];
  /** Supplied bundle exactness; false ⇒ labelled inexact, net diff cleared (A-03). */
  exact?: boolean;
}

export interface PlanPayload {
  text: string;
  /** Plan revision (`TaskPlan.version` in session storage). */
  revision: number;
  state?: PlanState;
}

export interface CheckPayload {
  /** Consumed via the single verification evidence model (checkModel). */
  evidence?: EvidenceInput | EvidenceView;
  rawOutput?: string;
  spillPath?: string;
  title?: string;
}

export interface BrowserInspectionPayload {
  report?: InspectReport | null;
  /** Send-report provenance (user-pressed, one-way human→context, V-11). */
  provenance?: string;
  sentByUser?: boolean;
  /** A-10 capture slots only — capture itself is F20/RP-U11. */
  screenshots?: readonly EvidenceMediaRef[];
}

export interface PrHandoffPayload {
  context: PullRequestContext;
  root?: string;
}

export type TodoSnapshotPayload = TodoSnapshot;

export type WalkthroughArtifactPayload = WalkthroughPayload;

export interface MediaPayload {
  media: MediaRef;
}

// --- Ref shapes ----------------------------------------------------------

interface ArtifactRefBase {
  id: string;
  taskId?: string;
  title?: string;
  /** Raw status spelling, preserved verbatim — never coerced (A-19). */
  status?: string;
  provenance?: string;
  versionRegime?: VersionRegime;
  /** Full original ref when normalised from seam data (unknown preservation). */
  raw?: unknown;
}

export type KnownArtifactRef =
  | (ArtifactRefBase & { kind: 'diff-bundle'; payload: DiffBundlePayload })
  | (ArtifactRefBase & { kind: 'plan'; payload: PlanPayload })
  | (ArtifactRefBase & { kind: 'check'; payload: CheckPayload })
  | (ArtifactRefBase & { kind: 'browser-inspection'; payload: BrowserInspectionPayload })
  | (ArtifactRefBase & { kind: 'pr-handoff'; payload: PrHandoffPayload })
  | (ArtifactRefBase & { kind: 'todo-snapshot'; payload: TodoSnapshotPayload })
  | (ArtifactRefBase & { kind: 'walkthrough'; payload: WalkthroughPayload })
  | (ArtifactRefBase & { kind: 'media'; payload: MediaPayload });

/** Unknown kind: `kind`/`status` verbatim, payload + raw preserved exactly. */
export interface UnknownArtifactRef extends ArtifactRefBase {
  kind: string;
  payload: unknown;
  raw: unknown;
}

export type AnyArtifactRef = KnownArtifactRef | UnknownArtifactRef;

const KIND_SET = new Set<string>(ARTIFACT_KINDS);

export function isKnownArtifactKind(kind: unknown): kind is ArtifactKind {
  return typeof kind === 'string' && KIND_SET.has(kind);
}

/** Label for a kind; unknown kinds keep their verbatim spelling (never coerced). */
export function artifactKindLabel(kind: string): string {
  return isKnownArtifactKind(kind) ? ARTIFACT_KIND_LABELS[kind] : kind;
}

/** Renderer component name; unknown kinds dispatch to the generic card. */
export function rendererIdForKind(kind: string): string {
  return isKnownArtifactKind(kind) ? ARTIFACT_RENDERERS[kind] : 'GenericArtifactCard';
}

/** Regime the card must state (A-13): explicit ref regime wins, else the kind default. */
export function versionRegimeForRef(ref: AnyArtifactRef): VersionRegime | null {
  if (isVersionRegime(ref.versionRegime)) return ref.versionRegime;
  return defaultVersionRegimeForKind(ref.kind);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringField(rec: Record<string, unknown>, key: string): string | undefined {
  const v = rec[key];
  return typeof v === 'string' && v !== '' ? v : undefined;
}

/**
 * Normalise seam data into a typed ref WITHOUT throwing or coercing:
 * known kinds keep their payload object; unknown kinds/statuses
 * keep kind, status and the full raw value verbatim (A-01/A-19).
 */
export function normalizeArtifactRef(raw: unknown): AnyArtifactRef {
  if (!isRecord(raw)) {
    return { id: 'unknown-artifact', kind: 'unknown', payload: raw, raw };
  }
  const id = stringField(raw, 'id') ?? stringField(raw, 'taskId') ?? 'unknown-artifact';
  const kindRaw = stringField(raw, 'kind') ?? 'unknown';
  const base: ArtifactRefBase = {
    id,
    ...(stringField(raw, 'taskId') !== undefined ? { taskId: stringField(raw, 'taskId') } : {}),
    ...(stringField(raw, 'title') !== undefined ? { title: stringField(raw, 'title') } : {}),
    ...(stringField(raw, 'status') !== undefined ? { status: stringField(raw, 'status') } : {}),
    ...(stringField(raw, 'provenance') !== undefined ? { provenance: stringField(raw, 'provenance') } : {}),
    ...(isVersionRegime(raw.versionRegime) ? { versionRegime: raw.versionRegime } : {}),
    raw,
  };
  const payload: unknown = raw.payload !== undefined ? raw.payload : raw;
  if (isKnownArtifactKind(kindRaw)) {
    return { ...base, kind: kindRaw, payload } as KnownArtifactRef;
  }
  return { ...base, kind: kindRaw, payload, raw };
}

/** Fallback collapsed line when a kind model supplies no richer title. */
export function fallbackCollapsedLine(ref: AnyArtifactRef): string {
  const label = artifactKindLabel(ref.kind);
  const detail = ref.title ?? ref.status ?? ref.id;
  return `${label} · ${detail}`;
}
