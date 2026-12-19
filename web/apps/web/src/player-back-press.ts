// SPDX-License-Identifier: MPL-2.0

/*
 * What the player's ← does when pressed (R41, D753 §2), for BackArrow (player-back.tsx) to draw: a
 * film playing alone here goes into picture-in-picture where the browser has it; otherwise, and where
 * the browser refuses, the player is left for the page above, as the browser's own Back does (D367).
 */

import type { MouseEvent, RefObject } from "react";

import { isOnTelevision } from "./input-mode.ts";
import { useBackTarget } from "./input-told.ts";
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

/** Whether the browser can put video in picture-in-picture now: none on a television, nor in Firefox. */
function hasPictureInPicture(video: HTMLVideoElement | null): video is HTMLVideoElement {
  return video !== null && !isOnTelevision() && document.pictureInPictureEnabled;
}

/**
 * The ←'s target, parent's page (home where none is known), and its press: a plain click puts the
 * video videoOf reads then in picture-in-picture, full screen left first, where it plays alone here and the browser has it, else leaves the player; a
 * click with a modifier is left to the browser, the link opening where it asks.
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
    video.requestPictureInPicture().catch(leave);
  };
  return { to, press };
}
