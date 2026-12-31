// SPDX-License-Identifier: MPL-2.0

import type { OfferChoice } from "@orpheum/sdk/up-next-offer";
import { useEffect, useState, type RefObject } from "react";

import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import {
  noteAutoplayed,
  useAnyPressForgetsAutoplays,
  useIsAskingStillWatching,
} from "./still-watching-run.ts";
import { overlayUpClass } from "./overlay-up.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// What Up next's offer over the film (up-next.tsx) hears and keeps: whether its film has played, the
// presses that answer it, its telling it shows, and autoplay's count.

/**
 * Whether video has played fileId: true from its first playing, or a timeupdate while it plays,
 * for a video already playing when it is handed over.
 */
export function useHasPlayed(video: VideoElement | null, fileId: number): boolean {
  const [playedFileId, setPlayedFileId] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (video === null || playedFileId === fileId) {
      return undefined;
    }
    const heard = (): void => {
      if (!video.paused) {
        setPlayedFileId(fileId);
      }
    };
    video.addEventListener("playing", heard);
    video.addEventListener("timeupdate", heard);
    return () => {
      video.removeEventListener("playing", heard);
      video.removeEventListener("timeupdate", heard);
    };
  }, [video, fileId, playedFileId]);
  return playedFileId === fileId;
}

/**
 * Autoplay's count while isCounting, standing while nothing of the player is seen (isPlayerSeen),
 * and onPlay once it runs out; where presses answer it, a run of autoplays with none between asks
 * "Still watching?" instead of counting (D339).
 */
export function useAutoplay(
  { isCounting, isPlayerSeen }: { readonly isCounting: boolean; readonly isPlayerSeen: boolean },
  isPressable: boolean,
  onPlay: () => void,
): { readonly isAsking: boolean; readonly secondsLeft: number } {
  useAnyPressForgetsAutoplays();
  const isAsking = useIsAskingStillWatching(isCounting && isPressable);
  const secondsLeft = useCountdown(isCounting && !isAsking, isPlayerSeen, () => {
    if (isPressable) {
      noteAutoplayed();
    }
    onPlay();
  });
  return { isAsking, secondsLeft };
}

/** Tells onShown, where given, as the offer comes to show: once each time it does. */
export function useTellsShown(isShown: boolean, onShown: (() => void) | undefined): void {
  const onShownRef = useLatest(onShown);
  useEffect(() => {
    if (isShown) {
      onShownRef.current?.();
    }
  }, [isShown, onShownRef]);
}

/**
 * The presses the offer hears while it shows: Back dismisses it, before anything else hears it,
 * unless isBackLeft, where all of the overlay shows and Back hides it (D407 §5); a press of the
 * player's own Back (OverlayBack) dismisses it in place of leaving, so the next one leaves; any other,
 * OK on its own button aside, stops its countdown; so does a click or tap anywhere but there.
 */
export function useChoiceOfPresses(parts: {
  readonly isShown: boolean;
  readonly isCounting: boolean;
  readonly isBackLeft: boolean;
  readonly playRef: RefObject<HTMLButtonElement | null>;
  readonly onChoice: (change: (choice: OfferChoice) => OfferChoice) => void;
}): void {
  const { isShown, isCounting, isBackLeft, playRef, onChoice } = parts;
  useCommands(
    "document",
    (detail, event) => {
      if (!isShown) {
        return;
      }
      if (detail.command === "back" && !isBackLeft) {
        event.preventDefault();
        onChoice(() => ({ isDismissed: true, isCancelled: true }));
        return;
      }
      const isPressingPlay =
        detail.command === "select" && document.activeElement === playRef.current;
      if (isCounting && !isPressingPlay) {
        onChoice((choice) => ({ ...choice, isCancelled: true }));
      }
    },
    { isCapture: true },
  );
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    const onClick = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest(`.${overlayUpClass}`) !== null) {
        event.preventDefault();
        event.stopPropagation();
        onChoice(() => ({ isDismissed: true, isCancelled: true }));
      }
    };
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
  }, [isShown, onChoice]);
  useEffect(() => {
    if (!isCounting) {
      return undefined;
    }
    const onPointer = (event: Event): void => {
      if (event.target instanceof Node && playRef.current?.contains(event.target) === true) {
        return;
      }
      onChoice((choice) => ({ ...choice, isCancelled: true }));
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [isCounting, playRef, onChoice]);
}

/**
 * The seconds autoplay has left while isCounting, one less each second from upNextCountdownMs, and
 * onPlay once they run out. The count stands while nothing of the player is seen (isSeen: neither
 * the tab nor the film in picture-in-picture or elsewhere beyond the page), and runs on from where it
 * stood as it is seen again: nothing autoplays for a person not there, while one who sees the film
 * playing on in picture-in-picture can still decide (D341 §3, amended 2026-12-07). A count started
 * again starts from the top.
 */
function useCountdown(isCounting: boolean, isSeen: boolean, onPlay: () => void): number {
  const allSeconds = Math.round(upNextCountdownMs / 1000);
  const [secondsLeft, setSecondsLeft] = useState(allSeconds);
  // A count started again starts from the top: adjusted as it renders.
  const [wasCounting, setWasCounting] = useState(isCounting);
  if (wasCounting !== isCounting) {
    setWasCounting(isCounting);
    setSecondsLeft(allSeconds);
  }
  const isRunning = isCounting && isSeen;
  const onPlayRef = useLatest(onPlay);
  const secondsLeftRef = useLatest(secondsLeft);
  useEffect(() => {
    if (!isRunning) {
      return undefined;
    }
    let left = secondsLeftRef.current;
    const timer = setInterval(() => {
      left -= 1;
      setSecondsLeft(left);
      if (left <= 0) {
        clearInterval(timer);
        onPlayRef.current();
      }
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [isRunning, onPlayRef, secondsLeftRef]);
  return secondsLeft;
}

/**
 * How long autoplay counts down before it plays the next episode, in ms: long enough to read the
 * offer and press, as every service's countdown is. A justified constant. It starts at the start
 * of the film's credits, where a segment says where they are, else at its end, so a fixed lead never
 * cuts the programme's last seconds (D139, D339; plans/up-next.md §3, §9).
 */
export const upNextCountdownMs = 10_000;
