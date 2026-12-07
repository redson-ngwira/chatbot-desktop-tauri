// Scoped banner stack — THE single renderer for the errors-owned
// `Banner` type (E15/X-13). Mounted by shell's `StatusStack.tsx` slot,
// which renders this component verbatim (or via its render prop) and
// maps `actionId`s to shell handlers; no second renderer and no second
// `Banner` type may exist. This component renders data only: retry
// dispatch goes through the injected `onAction` prop (no direct host
// invocation) and dismissal through `onDismiss`. Simultaneous scoped
// banners all render — the second never erases the first — and
// dismissing a guard banner (`readiness`/`global`) removes only that
// notice, never implying the guard passed.

import type { Banner } from '../../runtime/events.ts';
import {
  BANNER_STACK_CSS, bannerScopeClass, bannerScopeLabel,
  isGuardBanner, isReadinessBanner, orderBanners,
} from './BannerStackModel.ts';

/**
 * Mount props — identical in shape to shell's `BannerStackMountProps`
 * seam (`StatusStack.tsx`), so the shell can hand its props straight
 * through. `onAction(actionId, banner)` is the shell's handler-registry
 * dispatch; `onDismiss(id)` removes exactly one banner.
 */
export interface BannerStackProps {
  banners: readonly Banner[];
  onDismiss?: (id: string) => void;
  onAction?: (actionId: string, banner: Banner) => void;
}

export function BannerStack(props: BannerStackProps) {
  const ordered = orderBanners(props.banners);
  if (ordered.length === 0) return null;
  return (
    <div className="cm-banner-stack" data-banner-stack="errors">
      <style>{BANNER_STACK_CSS}</style>
      {ordered.map((banner) => {
        const readiness = isReadinessBanner(banner);
        const action = banner.retryAction;
        return (
          <div
            key={banner.id}
            role="alert"
            className={`cm-banner cm-banner--${bannerScopeClass(banner.scope)}${readiness ? ' cm-banner--readiness' : ''}`}
            data-banner-id={banner.id}
            data-scope={banner.scope}
            data-readiness={readiness || undefined}
            data-guard={isGuardBanner(banner) || undefined}
          >
            <span className="cm-banner-scope">{bannerScopeLabel(banner.scope)}</span>
            <span className="cm-banner-message">{banner.message}</span>
            {action ? (
              <button
                type="button"
                className="cm-banner-action cm-btn"
                disabled={props.onAction === undefined}
                title={props.onAction === undefined
                  ? 'Retry action is not wired by the host yet'
                  : action.label}
                onClick={() => props.onAction?.(action.actionId, banner)}
              >
                {action.label}
              </button>
            ) : null}
            {banner.dismissible ? (
              <button
                type="button"
                className="cm-banner-dismiss cm-btn"
                aria-label={`Dismiss ${banner.scope} notice`}
                disabled={props.onDismiss === undefined}
                title={props.onDismiss === undefined
                  ? 'Dismissing is not wired by the host yet'
                  : undefined}
                onClick={() => props.onDismiss?.(banner.id)}
              >
                Dismiss
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
