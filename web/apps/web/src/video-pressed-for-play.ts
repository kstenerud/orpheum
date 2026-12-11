// SPDX-License-Identifier: MPL-2.0

/**
 * The video an iPhone's Play page plays in, readied during the press that opened it. WebKit lets a
 * video play only in a press, or one that has once been played in a press (WebKit's lifting of its
 * restrictions at the first play in a gesture); the Play page asks its film to play once enough is
 * loaded, after the press, and Chrome on an iPhone refused it: the core's log said
 * pressLive=false lastPress=581 ms ago (the owner, staging, 2026-11-11: "In Chrome it went black
 * again"), where Safari had let it. A video played and at once paused in the press of a link to a Play
 * page is let play for good, and the Play page plays its film in that one (useVideoPressedForPlay):
 * every Play page after it too, Up next's among them, until the next such press readies another.
 *
 * Two are readied at each press on an iPad: the page readies a playback asked for again in the one
 * the film is not playing in, out of sight, while the film plays on in the other, and swaps them once
 * the next is ready (play-handover.ts). WebKit's leave to play is each video's own, so one readied
 * later, after the press, would be refused its play. An iPhone's press readies one: its page asks
 * again in its one video, as a second taking over drops iOS's own full screen
 * (isEveryFullScreenAVideosOwn; the owner, 2026-12-11).
 */

import { useState } from "react";

import { isEveryFullScreenAVideosOwn } from "./film-fullscreen.ts";
import { routeOfHref } from "./router.ts";

/** The videos a press readies, the Play page's film playing in either: an iPhone's one, else two. */
export type PressedVideos = readonly [HTMLVideoElement, HTMLVideoElement?];

/** The videos readied at the last press of a link to a Play page; undefined before the first. */
let readied: PressedVideos | undefined = undefined;

/** Stops following the presses, where followPressesOfPlay started. */
let stopFollowing: (() => void) | undefined = undefined;

/**
 * Readies a video at each press of a link to a Play page (readyAtThePress), from the app's start,
 * once, where isOn says the browser needs it: an iPhone's or an iPad's, whose every browser is
 * WebKit's. Elsewhere a press lets the page, not one video, play (Chromium's sticky activation).
 */
export function followPressesOfPlay(
  page: Document,
  isOn: boolean = isThisIos(navigator.userAgent),
): void {
  if (stopFollowing !== undefined || !isOn) {
    return;
  }
  const pressed = (event: Event): void => {
    readyAtThePress(page, event);
  };
  page.addEventListener("click", pressed, { capture: true });
  stopFollowing = () => {
    page.removeEventListener("click", pressed, { capture: true });
  };
}

/** Whether the user agent is an iPhone's, an iPad's or an iPod's, all of whose browsers are WebKit's. */
export function isThisIos(userAgent: string): boolean {
  return /\b(iPhone|iPad|iPod)\b/.test(userAgent);
}

/**
 * Readies two videos during a press of a link to a Play page, before the link is followed, and keeps
 * them for the Play page (useVideosPressedForPlay); one where the only full screen is a video's own,
 * an iPhone's, whose page never readies a second (isEveryFullScreenAVideosOwn).
 */
function readyAtThePress(page: Document, event: Event): void {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const href = link?.getAttribute("href") ?? null;
  if (href === null || routeOfHref(href).screen !== "play") {
    return;
  }
  readied = isEveryFullScreenAVideosOwn(page)
    ? [readiedVideo(page)]
    : [readiedVideo(page), readiedVideo(page)];
}

/**
 * A new video, played and at once paused in the press. The play has no film to play: its pause
 * rejects it, which is let go, the press it was played in being all it was for.
 */
function readiedVideo(page: Document): HTMLVideoElement {
  const video = page.createElement("video");
  video.playsInline = true;
  video.play().catch(() => undefined);
  video.pause();
  return video;
}

/**
 * The videos the Play page plays its film in: the two readied at the last press of a link to a Play
 * page (followPressesOfPlay), the same for as long as the page shows; undefined where none were, and
 * the player makes its own.
 */
export function useVideosPressedForPlay(): PressedVideos | undefined {
  const [videos] = useState(() => readied);
  return videos;
}

/**
 * Which of the pressed videos a playback plays in: the first, unless the film plays in it now (inUse),
 * when the playback readied to take over from it plays in the other (play-handover.ts), if a press
 * readied two.
 */
export function pressedVideoBeside(
  videos: PressedVideos,
  inUse: HTMLVideoElement | undefined,
): HTMLVideoElement {
  return videos[0] === inUse ? (videos[1] ?? videos[0]) : videos[0];
}

/** Test-only: forgets what was followed and readied, as a new page load would. */
export function forgetVideoPressedForPlay(): void {
  readied = undefined;
  stopFollowing?.();
  stopFollowing = undefined;
}
