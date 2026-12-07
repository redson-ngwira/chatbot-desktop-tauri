// Scoped status stack SLOT (S-13, X-13). Shell owns no banner type and
// no banner markup: the `Banner` type lives in src/runtime/events.ts
// (errors F14a) and the single renderer `BannerStack.tsx` is errors-
// owned (F14b/E15, not yet built). This file only mounts that renderer
// where it will land — injected by the host as `children` (or an
// explicit render prop) — and maps banner `actionId`s to shell
// handlers. Until F14b supplies the renderer the slot renders an empty
// labelled placeholder: notices held in the store are never re-rendered
// by a second, shell-local renderer, and dismissing one notice can
// never clear another or masquerade as a guard passing (B5/B13).

import type { ReactNode } from 'react';
import type { Banner } from '../../runtime/events.ts';

export type { Banner };

export type BannerActionHandler = (actionId: string, banner: Banner) => void;
export type BannerDismissHandler = (id: string) => void;

export interface BannerStackMountProps {
  banners: readonly Banner[];
  onDismiss?: BannerDismissHandler;
  onAction?: BannerActionHandler;
}

export interface StatusStackProps extends BannerStackMountProps {
  /** The errors-owned BannerStack element once F14b lands. When given
   * it is rendered verbatim; shell adds no banner markup around it. */
  children?: ReactNode;
  /** Alternative seam: render-prop for the errors renderer. */
  renderBannerStack?: (props: BannerStackMountProps) => ReactNode;
}

export function StatusStack(props: StatusStackProps) {
  const mountProps: BannerStackMountProps = {
    banners: props.banners,
    onDismiss: props.onDismiss,
    onAction: props.onAction,
  };
  return (
    <section aria-label="Status notices" data-status-stack-slot="banner-stack">
      {props.children ?? props.renderBannerStack?.(mountProps) ?? (
        <div data-banner-stack-slot-pending="errors-bannerstack-f14b" />
      )}
    </section>
  );
}
