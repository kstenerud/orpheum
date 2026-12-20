// SPDX-License-Identifier: MPL-2.0

/**
 * What the browser this runs in can play: the SDK's playableFormatsFrom asked through this page's
 * own media element and MediaSource (the SDK's MediaProbe).
 */

import { playableFormatsFrom, type PlayableFormats } from "@orpheum/sdk/playable-formats";

/** The formats the browser this runs in can play. */
export function browserPlayableFormats(): PlayableFormats {
  const element = document.createElement("video");
  // Safari on iOS has ManagedMediaSource instead; canPlayType answers for it there.
  const hasMediaSource = "MediaSource" in globalThis;
  return playableFormatsFrom({
    canPlayType: (type) => element.canPlayType(type),
    isTypeSupported: (type) => hasMediaSource && MediaSource.isTypeSupported(type),
    userAgent: navigator.userAgent,
  });
}
