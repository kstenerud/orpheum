// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-link.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useDeviceForm } from "./device-on-root.ts";
import { useInputMode } from "./input-mode.ts";
import { canShareLinks } from "./web-share.ts";

/** How a link's Copy link and Share… stand (together-link.tsx's LinkActions) on this device. */
export interface LinkActionsLayout {
  /** Whether Share… is offered: where the device can send a link itself. */
  readonly canShare: boolean;
  /**
   * Whether Share… comes first and is the main one, Copy link after it and plainer: on a touch
   * screen, which sends from where it is. Else Copy link is first and the main one.
   */
  readonly isShareFirst: boolean;
  /** Whether they stand one over the other, each the column's width: on a phone (the boards' PhoneFlowLink). */
  readonly isStacked: boolean;
}

/** How a link's actions stand on this device, kept as its pointer or its width changes. */
export function useLinkActionsLayout(): LinkActionsLayout {
  const canShare = canShareLinks();
  const isTouch = useInputMode() === "touch";
  const isStacked = useDeviceForm() === "phone";
  return { canShare, isShareFirst: canShare && isTouch, isStacked };
}
