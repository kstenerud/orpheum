// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of player-overlay.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import { useRef, type RefObject } from "react";
import type { OverlayRefs } from "./overlay-presses.ts";

/** The overlay's own refs, with the video, the picture it lies over and its ▶ if given (OverlayOver). */
export function useOverlayRefs(
  videoRef: RefObject<HTMLVideoElement | null>,
  pictureRef: RefObject<HTMLElement | null>,
  givenPlayRef: RefObject<HTMLDivElement | null> | undefined,
): OverlayRefs {
  const overlayRef = useRef<HTMLDivElement>(null);
  const ownPlayRef = useRef<HTMLDivElement>(null);
  const playRef = givenPlayRef ?? ownPlayRef;
  const scrubRef = useRef<HTMLInputElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const convenienceRef = useRef<HTMLDivElement>(null);
  return { overlayRef, playRef, scrubRef, buttonsRef, videoRef, pictureRef, convenienceRef };
}
