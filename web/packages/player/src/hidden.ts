// SPDX-License-Identifier: MPL-2.0

/**
 * Pauses a film whose page is hidden (D287): an iPhone's page told it plays as a video app's, so the
 * silent switch does not mute it, also plays its sound on with Safari in the background, the picture
 * gone (the owner, 2026-10-12: "I've backgrounded the browser, but the audio from the movie is still
 * playing"). As YouTube's page does, and as iOS did before, the film waits; a film in
 * picture-in-picture, still watched, plays on. In a Watch Together group the pause is the browser's,
 * not its person's (followGroup's page), and the player rejoins the group as the page is shown again.
 * Only a handheld's: a computer's hidden tab is one of several open beside the film, which plays on
 * as a computer's video does elsewhere (the owner, Firefox, 2026-10-25: "Browser shouldn't auto-pause
 * playback when you switch to another tab").
 * A film playing on an AirPlay receiver (D473) plays on too: it is watched on the television, the
 * phone only its remote; if the browser pauses it as it goes to the background, it is played again as
 * the page is shown.
 */

import { isOnWirelessTarget, type WirelessTargeted } from "./airplay.ts";
import type { MediaElement } from "@orpheum/sdk/media-element";

/** The page a film is on: whether it is hidden, its picture-in-picture video, and its events. */
export interface HiddenPage {
  readonly visibilityState: DocumentVisibilityState;
  readonly pictureInPictureElement?: Element | null;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

/**
 * The film: whether it plays, Safari's presentation mode and whether it plays on a wireless target
 * where it has them, and pausing and playing it.
 */
export type PausedFilm = Pick<MediaElement, "paused" | "pause" | "play"> &
  WirelessTargeted & {
    readonly webkitPresentationMode?: string;
  };

/**
 * Whether media, any element, typed as WebKit's or not, is shown in picture-in-picture now: the
 * page's, or Safari's presentation mode.
 */
export function isInPictureInPicture(
  media: object,
  page: Pick<HiddenPage, "pictureInPictureElement">,
): boolean {
  return (
    Object.is(page.pictureInPictureElement, media) ||
    ("webkitPresentationMode" in media && media.webkitPresentationMode === "picture-in-picture")
  );
}

/**
 * Whether media, any element, typed as WebKit's or not, is shown now in its own full screen, an
 * iPhone's full-screen player (WebKit's webkitDisplayingFullscreen), not a page's element full screen.
 */
export function isInItsOwnFullScreen(media: object): boolean {
  return "webkitDisplayingFullscreen" in media && media.webkitDisplayingFullscreen === true;
}

/**
 * Whether media, any element, is shown now where its page's controls are not, so a pause or a play
 * there is made by controls the page cannot mark (D630 §1): on a wireless receiver (AirPlay, D522
 * §2), in an iPhone's full-screen player (isInItsOwnFullScreen), or in picture in picture.
 */
export function hasControlsBeyondThePage(
  media: object,
  page: Pick<HiddenPage, "pictureInPictureElement">,
): boolean {
  return (
    isOnWirelessTarget(media) || isInItsOwnFullScreen(media) || isInPictureInPicture(media, page)
  );
}

/** What says whether the browser is a handheld's: its pointer, and its touch points. */
export interface HandheldSigns {
  readonly maxTouchPoints: number;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- MediaQueryList's own name
  matchMedia(query: string): { readonly matches: boolean };
}

/**
 * Whether the browser is a phone's or a tablet's, where a hidden page is the browser gone to the
 * background: its main pointer is a finger, and it has touch. A computer with a touch screen keeps
 * a mouse or a trackpad as its main pointer.
 */
export function isHandheld(signs: HandheldSigns): boolean {
  return signs.maxTouchPoints > 0 && signs.matchMedia("(pointer: coarse)").matches;
}

/**
 * On a handheld (isHandheld), pauses media each time page is hidden while it plays, unless it is in
 * picture-in-picture or on a wireless target (AirPlay); one playing on a wireless target as the page
 * was hidden and paused when it is shown is played again. Elsewhere does nothing. Returns the stopping.
 */
export function pauseWhenHidden(
  media: PausedFilm,
  page: HiddenPage,
  isOnHandheld: boolean,
): () => void {
  if (!isOnHandheld) {
    return () => undefined;
  }
  let wasPlayingOnTarget = false;
  const onVisibility = (): void => {
    if (page.visibilityState !== "hidden") {
      if (wasPlayingOnTarget && media.paused) {
        media.play().catch(() => undefined);
      }
      wasPlayingOnTarget = false;
      return;
    }
    const isOnTarget = isOnWirelessTarget(media);
    wasPlayingOnTarget = isOnTarget && !media.paused;
    if (!media.paused && !isInPictureInPicture(media, page) && !isOnTarget) {
      media.pause();
    }
  };
  page.addEventListener("visibilitychange", onVisibility);
  return () => {
    page.removeEventListener("visibilitychange", onVisibility);
  };
}
