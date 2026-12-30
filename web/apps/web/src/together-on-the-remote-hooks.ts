// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of together-on-the-remote.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useCastSent } from "./session-store.ts";

/**
 * Whether this device casts while its session plays a film: the device it casts to plays the film
 * in its place (play-group.tsx's ViewingArea), and the page is the cast's controls. A guest by
 * link casts with no cast made (isTheGuestsPartCast): a Chromecast takes their part (D518).
 */
export function useIsCastingTheGroupsFilm(
  snapshot: TogetherSnapshot | undefined,
  isTheGuestsPartCast = false,
): boolean {
  const sending = useCastSent();
  const isCasting = isTheGuestsPartCast || sending?.isAccepted === true;
  return isCasting && (snapshot?.group?.fileId ?? 0) !== 0;
}
