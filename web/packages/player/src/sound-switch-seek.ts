// SPDX-License-Identifier: MPL-2.0

import type { VideoElement } from "@orpheum/sdk/media-element";
import { playerMovedItselfEvent } from "@orpheum/sdk/together-player-events";

import { seekTo } from "./seek-to.ts";

/**
 * Seeks media to where it plays, as another audio track chosen is heard, so its decoder starts
 * afresh from the new track's chunks: a Chromecast's decoder plays on the old track's sound it had
 * decoded and queued after hls.js flushed the sound's buffer, the two heard at once, distorted, then
 * the old alone, for up to half a minute before the new one (the owner's Chromecast, staging,
 * 2026-12-31; idiosyncrasies.md, "A Chromecast plays on the old audio track after a switch"). A
 * seeking video is left be, its seek decoding afresh already. The seek is told first
 * as the player's own (playerMovedItselfEvent, "soundSwitch"), so Watch Together takes it for no
 * person's, and noted.
 */
export function seekWhereItPlays(
  media: Pick<VideoElement, "currentTime" | "seeking" | "dispatchEvent">,
  note: (line: string) => void,
): void {
  if (media.seeking) {
    return;
  }
  const positionMs = media.currentTime * 1000;
  media.dispatchEvent(new CustomEvent(playerMovedItselfEvent, { detail: "soundSwitch" }));
  seekTo(media, positionMs);
  note(
    `sought to where it plays, ${(positionMs / 1000).toFixed(2)} s, for its decoder to take the sound switched in`,
  );
}
