// SPDX-License-Identifier: MPL-2.0

import { artUrl } from "@orpheum/sdk/client";
import { useEffect } from "react";

import { useTitleReadIfAny } from "./title-read.ts";

/**
 * What the browser's media controls (a lock screen, a notification, the desktop's) show of the film
 * playing here: its name and its poster (R90; the plan's answers, 2026-12-19). Their actions are the
 * ControlSet's (usePlayerCommands, player-commands.ts).
 */

/**
 * Names the film the person's player plays to the browser's media controls while mounted, by the
 * title itemId names, read, its poster as their artwork; titleName while the read is not in, or
 * where none is named. Cleared as it goes. A browser with no Media Session reads nothing.
 */
export function usePlayedMediaMetadata(
  itemId: number | undefined,
  titleName: string | undefined,
): void {
  const read = useTitleReadIfAny(hasMediaMetadata() ? itemId : undefined);
  const title = read.state === "loaded" ? read.value : undefined;
  useMediaMetadata(title?.name ?? titleName, title?.art.posterSha256 ?? undefined);
}

/**
 * Names title to the browser's media controls while mounted, its poster posterSha256 as their
 * artwork where there is one; nothing where the browser has no Media Session, or no title is known.
 */
export function useMediaMetadata(
  title: string | undefined,
  posterSha256: string | undefined,
): void {
  useEffect(() => {
    if (title === undefined || !hasMediaMetadata()) {
      return undefined;
    }
    const session = navigator.mediaSession;
    session.metadata = new MediaMetadata({
      title,
      artwork:
        posterSha256 === undefined
          ? []
          : [{ src: artUrl(posterSha256, "portrait-m", "jpeg"), type: "image/jpeg" }],
    });
    return () => {
      session.metadata = null;
    };
  }, [title, posterSha256]);
}

/** Whether the browser's media controls can be told what plays. */
function hasMediaMetadata(): boolean {
  return "mediaSession" in navigator && "MediaMetadata" in window;
}
