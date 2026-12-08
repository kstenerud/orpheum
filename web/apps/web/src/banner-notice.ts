// SPDX-License-Identifier: MPL-2.0

import type { ReactNode } from "react";

// What a page's banners (banner.tsx) show: a notice, its tone and its one way to be put away.

/** A banner's tone (D538): information, in the status blue, or a warning, the triangle's yellow. */
type BannerTone = "information" | "warning";

/**
 * How a banner is put away, its one way (D538): a Dismiss, a quiet "Remind me tomorrow" in its
 * place, or nothing, where it goes by itself as its cause ends.
 */
export type BannerPutAway =
  | { readonly kind: "dismiss"; readonly onDismiss: () => void }
  | { readonly kind: "remind tomorrow"; readonly onRemind: () => void }
  | { readonly kind: "none" };

/** A notice a page's banners may show (Banners): its key, its tone and what it says and does. */
export interface BannerNotice {
  readonly key: string;
  readonly tone: BannerTone;
  /** Whether it came after the page was drawn, so a screen reader says it at once (role alert). */
  readonly isAnnounced?: boolean;
  /** Its words, a line or two. */
  readonly text: ReactNode;
  /** What it offers after its words: a link or a button or two ("Update now", "Reload"). */
  readonly actions?: ReactNode;
  readonly putAway: BannerPutAway;
}
