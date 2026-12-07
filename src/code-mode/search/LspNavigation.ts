// LSP navigation client (SE-13; F22 consumer half over rust RP-U25).
// Closed ops only. The RP-U25 host is IPC-only (no new command
// string): results ride existing search/read responses, so this
// module defines the seam shapes the host composition injects
// (`LspRequestFn`) plus honest availability derivation. Server
// absent/cold = named `unavailable-by-platform`, never an empty
// result masquerading as "not found". Field spellings assumed for
// RP-U25 reconciliation. Workspace key is seeded from the panel's
// scope root (SE-15 root-equality check, panel-side).
import type { SearchModeAdvertisement } from '../bridge/shapes/project.ts';

/** Closed navigation operations (SE-13) — diagnostics stay with checks. */
export const LSP_OPS = [
  'definition',
  'references',
  'implementation',
  'hover',
  'workspaceSymbol',
  'documentSymbol',
] as const;
export type LspOp = (typeof LSP_OPS)[number];

export const LSP_OP_LABELS: Record<LspOp, string> = {
  definition: 'Definition',
  references: 'References',
  implementation: 'Implementation',
  hover: 'Hover',
  workspaceSymbol: 'Workspace symbol',
  documentSymbol: 'Document symbols',
};

export interface LspLocation {
  path: string;
  line: number;
  column: number;
}

export interface LspNavigationRequest {
  op: LspOp;
  /** Workspace key: the panel scope root (SE-15). */
  root: string;
  path?: string;
  line?: number;
  column?: number;
  /** Symbol query for workspaceSymbol/documentSymbol. */
  query?: string;
}

export type LspNavigationResult =
  | { state: 'ok'; op: LspOp; locations: LspLocation[]; text?: string }
  | { state: 'unavailable-by-platform'; op: LspOp; reason: string };

/** Injected host seam (RP-U25 composition supplies the transport). */
export type LspRequestFn = (
  req: LspNavigationRequest,
) => Promise<LspNavigationResult>;

export type LspAvailability = 'available' | 'unavailable-by-platform';

/** Named absence reason shown in the panel (B9), never "not found". */
export const LSP_UNAVAILABLE_REASON =
  'LSP navigation unavailable — no language server is configured for this workspace (unavailable-by-absence, not “not found”).';

/**
 * Availability from the search advertisement + seam presence: both
 * the backend flag and an injected seam are required, so no fake
 * enabled action can render.
 */
export function lspAvailability(
  advertised: SearchModeAdvertisement | null | undefined,
  seam: LspRequestFn | undefined,
): LspAvailability {
  return advertised?.lsp === true && seam !== undefined
    ? 'available'
    : 'unavailable-by-platform';
}

/**
 * Run one closed op. Without an advertised+injected seam this
 * resolves to the named unavailable state; a seam failure is also
 * named (never an empty result). Zero locations from an available
 * server is a true "no results" and stays distinguishable.
 */
export async function requestLspNavigation(
  req: LspNavigationRequest,
  deps: {
    advertised?: SearchModeAdvertisement | null;
    request?: LspRequestFn;
  },
): Promise<LspNavigationResult> {
  if (lspAvailability(deps.advertised, deps.request) !== 'available') {
    return {
      state: 'unavailable-by-platform',
      op: req.op,
      reason: LSP_UNAVAILABLE_REASON,
    };
  }
  try {
    return await (deps.request as LspRequestFn)(req);
  } catch {
    return {
      state: 'unavailable-by-platform',
      op: req.op,
      reason: 'LSP request failed — the language server did not respond. Results are unavailable, not empty.',
    };
  }
}

/** One-line panel rendering of a navigation result (B9 honesty). */
export function lspResultLine(result: LspNavigationResult): string {
  if (result.state === 'unavailable-by-platform') return result.reason;
  if (result.text !== undefined && result.text !== '') return result.text;
  const n = result.locations.length;
  return n === 0
    ? 'No locations reported by the language server.'
    : `${n} location${n === 1 ? '' : 's'} — open a result to jump there.`;
}
