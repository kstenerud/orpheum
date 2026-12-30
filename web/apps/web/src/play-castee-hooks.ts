// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of play-castee.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./cast-words.ts";
import { tabStorage } from "./browser-storage.ts";
import type { Cast } from "./cast.ts";
import { useRemoteTitle, type CastOn } from "./castee-film.ts";
import { useFilmInTheBar } from "./play-way-back.ts";
import { useMembership, useViewerMembership } from "./together-membership.ts";
import type { Resource } from "./use-resource.ts";

/** Whether this tab takes part in a Watch Together session, as its host or a signed-in guest. */
export function useIsInASession(): boolean {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useViewerMembership() !== undefined;
  return isHosting || isViewing;
}

/**
 * The cast's title (useRemoteTitle), put in the bar as this device's film, each episode as the cast
 * moves on, as the player puts its own (D787 §1); not a signed-in guest's, whose bar has the host's
 * (D787 §6); with it the bar's way back, as where the film plays here (useFilmInTheBar).
 */
export function useCastTitlePlayed(
  casts: Resource<readonly Cast[]>,
  sent: CastOn,
): ReturnType<typeof useRemoteTitle> {
  const title = useRemoteTitle(casts, sent);
  const isAGuest = useViewerMembership() !== undefined;
  useFilmInTheBar({ fileId: sent.fileId, itemId: title.itemId }, title.upward, {
    isPlayedHere: !isAGuest,
  });
  return title;
}
