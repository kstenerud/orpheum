// SPDX-License-Identifier: MPL-2.0

/**
 * Starting a film puts it in the bar (D787 §1): the player and the cast's remote call this as their
 * film opens, an episode moving on to the next moving the bar with it. Its title is read afresh for
 * its play count as it starts, the mark against which the server's verdict is read (device-film.ts).
 */

import { useEffect } from "react";

import { putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { readTitle, titleKey } from "./item-detail.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { useServices } from "./services.ts";
import { handAnswer } from "./use-resource.ts";

/**
 * Puts fileId of itemId in the bar as this device's film, where isPlayedHere; none where unknown,
 * and never for a guest by link, whose bar the group's film may not outlive (D787 §6).
 */
export function useDeviceFilmPlayed(
  fileId: number,
  itemId: number | undefined,
  isPlayedHere: boolean,
): void {
  const { api } = useServices();
  const isALinkGuest = useWhoIsHere() === "linkGuest";
  const isPut = isPlayedHere && !isALinkGuest;
  useEffect(() => {
    if (!isPut || itemId === undefined) {
      return undefined;
    }
    putDeviceFilm({ fileId, itemId });
    const asking = new AbortController();
    readTitle(api, itemId, asking.signal).then(
      (title) => {
        handAnswer(titleKey(itemId), title);
        // A newer start in another tab, or a × meanwhile, wins.
        if (readDeviceFilm()?.fileId === fileId) {
          putDeviceFilm({ fileId, itemId, playCountAtStart: title.playCount ?? 0 });
        }
      },
      () => undefined, // unread, no finish is told by a count: the bar keeps the film until ×
    );
    return () => {
      asking.abort();
    };
  }, [api, fileId, itemId, isPut]);
}
