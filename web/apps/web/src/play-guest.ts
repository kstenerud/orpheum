// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk";
import { createContext, useContext, type Context } from "react";

import type { KeptVideo } from "./together-tap.ts";

// Who the Play page plays for when that is a guest: what its pieces, and the app's, read of it.

/**
 * What a guest by link, signed in to nothing, brings to the Play page of their group's film from the
 * page around it (play-join.tsx's GuestsWayIn), which holds it across the films the group plays: the
 * session's kept video, whether they joined on this page, and how their session ends there.
 */
export interface LinkGuest {
  readonly kept: KeptVideo;
  /** Whether the page joined by the link itself, rather than came back to the membership. */
  readonly hasJoinedHere: boolean;
  readonly onOver: (reason: TogetherEndReason) => void;
}

/** The guest by link a Play page shows the group's film to; undefined for anyone signed in. */
export const LinkGuestContext: Context<LinkGuest | undefined> = createContext<
  LinkGuest | undefined
>(undefined);

/** The guest by link the Play page plays for (LinkGuestContext), or undefined. */
export function useLinkGuest(): LinkGuest | undefined {
  return useContext(LinkGuestContext);
}
