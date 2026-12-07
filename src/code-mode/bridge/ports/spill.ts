// Spill port (B-U4, PLAN F22 additive pin): the ONLY home of the
// `code_read_spill` command string. Wraps the Rust private spill
// store (RP-U18); argument/field spellings (`{locator}` in,
// `{locator, text, bytes}` out) are assumed for reconciliation with
// the sibling Rust agent. Locator reads are exempt from re-spilling
// (read->spill->read loop guard); session prices the preview inside
// the 16 KiB cap and never re-spills a read result.

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { SpillReadResult } from '../shapes/media.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Read one whole spilled result back by its locator (B-U4). */
export function codeReadSpill(
  locator: string,
  invoke: BridgeInvoke = defaultInvoke,
): Promise<SpillReadResult> {
  return invoke('code_read_spill', { locator });
}
