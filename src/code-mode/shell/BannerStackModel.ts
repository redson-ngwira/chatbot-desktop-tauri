// Banner stacking model (E15): the pure ordering/dedupe half of the
// single Banner renderer (`BannerStack.tsx`). The `Banner` type itself
// is errors-owned (Folder 14a, `src/runtime/events.ts` — X-13); nothing
// here defines a second banner shape. Ordering is scope precedence:
// `readiness` (boot/cross-cutting guard) first, then `global`, then
// pane-local and task-scoped banners in arrival order. Dedupe is by
// banner `id` only, mirroring the store reducer's replace-in-place
// push: a re-pushed id updates its text/action at its first position,
// while two distinct ids always both render (a second simultaneous
// failure never erases the first — E15 acceptance).

import type { Banner } from '../../runtime/events.ts';

export type { Banner };

export const READINESS_SCOPE = 'readiness';
export const GLOBAL_SCOPE = 'global';

/** Lower ranks stack higher: readiness guard, then global, then local. */
export function bannerScopeRank(scope: string): number {
  if (scope === READINESS_SCOPE) return 0;
  if (scope === GLOBAL_SCOPE) return 1;
  return 2;
}

export function isReadinessBanner(banner: Banner): boolean {
  return banner.scope === READINESS_SCOPE;
}

/**
 * Guard banners (`readiness`, `global`): dismissing one removes only
 * that notice — it never implies the underlying guard passed (S-13/B5).
 * The renderer marks these so hosts/tests can assert the distinction.
 */
export function isGuardBanner(banner: Banner): boolean {
  return banner.scope === READINESS_SCOPE || banner.scope === GLOBAL_SCOPE;
}

/**
 * Dedupe by `id` (last write wins, first position kept) then stable
 * scope-rank ordering. Distinct ids — even with identical scope and
 * message — are kept: simultaneous failures stay simultaneously visible.
 */
export function orderBanners(banners: readonly Banner[]): Banner[] {
  const byId = new Map<string, { banner: Banner; index: number }>();
  banners.forEach((banner, index) => {
    const prior = byId.get(banner.id);
    byId.set(banner.id, { banner, index: prior?.index ?? index });
  });
  return [...byId.values()]
    .sort((a, b) =>
      bannerScopeRank(a.banner.scope) - bannerScopeRank(b.banner.scope) || a.index - b.index)
    .map((entry) => entry.banner);
}

/** CSS-safe scope slug for the per-banner modifier class. */
export function bannerScopeClass(scope: string): string {
  const slug = scope.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug === '' ? 'plain' : slug;
}

/** Visible scope text — signals are distinguished by label, never colour alone (E13/E14). */
export function bannerScopeLabel(scope: string): string {
  return scope === '' ? 'Notice' : scope.charAt(0).toUpperCase() + scope.slice(1);
}

/**
 * Scoped styles for the single renderer, using shell theme tokens with
 * neutral fallbacks. The `readiness` scope is the guarded boot surface:
 * it gets the strongest border/weight so a readiness failure can never
 * be mistaken for an ordinary pane-local notice.
 */
export const BANNER_STACK_CSS = [
  '.cm-banner-stack{display:flex;flex-direction:column;gap:var(--cm-space-1,4px)}',
  '.cm-banner{display:flex;align-items:center;gap:var(--cm-space-2,8px);flex-wrap:wrap;border:1px solid var(--cm-border-strong,#b9bfc7);border-left:3px solid var(--cm-danger,#b3261e);border-radius:var(--cm-radius-sm,5px);background:var(--cm-danger-soft,#fdecea);color:var(--cm-text,#1c1f24);padding:var(--cm-space-2,8px) var(--cm-space-3,12px);font-size:var(--cm-font-size-sm,12px)}',
  '.cm-banner--readiness{border-left-width:6px;border-color:var(--cm-danger,#b3261e);font-weight:600}',
  '.cm-banner-scope{flex:none;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--cm-danger,#b3261e)}',
  '.cm-banner-message{flex:1 1 200px;min-width:0;overflow-wrap:anywhere}',
  '.cm-banner-action,.cm-banner-dismiss{flex:none}',
].join('\n');
