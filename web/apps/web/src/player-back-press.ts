// SPDX-License-Identifier: MPL-2.0

/*
 * What the player's ← does when pressed (R41, D753 §2), for BackArrow (player-back.tsx) to draw: the
 * player is left for the page above, as the browser's own Back does (D367), and a film playing alone
 * here goes into picture-in-picture first where the browser has it, playing on there, its Play page
 * kept hidden under the page above (picture-in-picture-kept.ts); where the browser has none, or
 * refuses, the film stops with the player, its place kept for Resume. Where the browser has Document
 * picture-in-picture and the film plays in a kept video, it goes to the film's own window instead,
 * its caption the page's (film-window.ts, D764).
 */

import type { MouseEvent, RefObject } from "react";

import {
  documentPictureInPictureOf,
  keptSlotOf,
  openFilmWindow,
  type FilmWindow,
} from "./film-window.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useBackTarget } from "./input-told.ts";
import { keepInPictureInPicture } from "./picture-in-picture-kept.ts";
import type { Route } from "./router.ts";
import { useServices } from "./services.ts";
import { useSessionOutput } from "./session-store.ts";
import { useCompany } from "./together-membership.ts";
import type { Crumb } from "./upward.ts";

/** The reader of the video a ref holds as the ← is pressed, for a ← over the film (OverlayBack). */
export function videoHeldBy(
  ref: RefObject<HTMLVideoElement | null>,
): () => HTMLVideoElement | null {
  return () => ref.current;
}

/**
 * Whether the browser can put video in a window of its own now: none on a television, nor in
 * Firefox.
 */
function hasPictureInPicture(video: HTMLVideoElement | null): video is HTMLVideoElement {
  return (
    video !== null &&
    !isOnTelevision() &&
    (document.pictureInPictureEnabled || documentPictureInPictureOf(window) !== undefined)
  );
}

/**
 * Puts video in a window of its own where it can: in the film's own window where the browser has
 * Document picture-in-picture and video is a kept one, its slot's nodes the page's own; else in the
 * browser's picture-in-picture. Answers the film's window, if that is where it went.
 */
async function intoAWindow(video: HTMLVideoElement): Promise<FilmWindow | undefined> {
  const api = documentPictureInPictureOf(window);
  const slot = keptSlotOf(video);
  if (api !== undefined && slot !== undefined) {
    return await openFilmWindow(api, window, { video, slot });
  }
  await video.requestPictureInPicture();
  return undefined;
}

/**
 * The ←'s target, parent's page (home where none is known), and its press: a plain click leaves the
 * player, the video videoOf reads then put in picture-in-picture first, full screen left, where it
 * plays alone here and the browser has it, and kept playing there (keepInPictureInPicture); a click
 * with a modifier is left to the browser, the link opening where it asks.
 */
export function useBackPress(
  parent: Crumb | undefined,
  videoOf: () => HTMLVideoElement | null,
): { readonly to: Route; readonly press: (event: MouseEvent<HTMLAnchorElement>) => void } {
  const { navigation } = useServices();
  const company = useCompany();
  const output = useSessionOutput();
  const isAlone = company.kind === "alone" && output.where.kind === "here";
  const to: Route = parent?.to ?? { screen: "home" };
  useBackTarget(to);
  const leave = (): void => {
    navigation.up(to, parent?.isIt ?? ((route) => route.screen === "home"));
  };
  const press = (event: MouseEvent<HTMLAnchorElement>): void => {
    const isPlain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!isPlain) {
      return;
    }
    event.preventDefault();
    const video = videoOf();
    if (!isAlone || !hasPictureInPicture(video)) {
      leave();
      return;
    }
    // In full screen, which would stay over the page with the film gone to its window, left first.
    if ((document.fullscreenElement ?? null) !== null) {
      void document.exitFullscreen().catch(() => undefined);
    }
    // Asked in the press, as the browser wants; refused, the film is left as where there is none.
    // Kept before the player is left, so its Play page stays, under the page above, as it goes.
    const at = navigation.route();
    intoAWindow(video).then((filmWindow) => {
      if (at.screen === "play") {
        keepInPictureInPicture(at, video, filmWindow);
      } else {
        filmWindow?.close();
      }
      leave();
    }, leave);
  };
  return { to, press };
}
