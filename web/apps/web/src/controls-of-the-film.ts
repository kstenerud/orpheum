// SPDX-License-Identifier: MPL-2.0

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { fillTheScreen, toggleFullScreen } from "./film-fullscreen.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { useCommands } from "./input-layer.tsx";
import { answerPlayerCommand } from "./player-commands.ts";
import { isAMousesClick, TouchClock, touchClockEvents } from "./player-taps.ts";
import { keepThePressForTheStart } from "./start-refused.ts";

// The player's own controls' ways with the page (page-controls.tsx draws them): the stage put full
// screen as the player opens, a mouse's presses on the film, Down from the film into the bar under
// it, play focused as full screen ends, and the page kept at the bar's foot.

/** Focuses play in playRef as the overlay ends (full screen left), once the bar under is drawn. */
export function usePlayFocusedAsFullScreenEnds(
  isFullScreen: boolean,
  playRef: RefObject<HTMLButtonElement | null>,
): void {
  const wasFullScreenRef = useRef(isFullScreen);
  useEffect(() => {
    if (wasFullScreenRef.current && !isFullScreen) {
      focusWithTheBrowsersRing(playRef.current);
    }
    wasFullScreenRef.current = isFullScreen;
  }, [isFullScreen, playRef]);
}

/** Every element laid out before element in the page: its earlier siblings, and its ancestors'. */
function laidBefore(element: Element): Element[] {
  const before: Element[] = [];
  for (let within: Element | null = element; within !== null; within = within.parentElement) {
    for (let earlier = within.previousElementSibling; earlier !== null;) {
      before.push(earlier);
      earlier = earlier.previousElementSibling;
    }
  }
  return before;
}

/**
 * Where the page is taller than the screen, scrolls it to end on the bar's foot, as the bar is drawn,
 * as its size changes or that of anything over it, and as the window's does (the owner, 2026-11-28: "If there really isn't enough room, the
 * page should be scrolled to the bottom so that all of the controls are present"). The page fits
 * wherever the film's box can give way (play.css), and nothing moves then.
 */
export function usePageAtItsFoot(barRef: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (bar === null) {
      return undefined;
    }
    const showFoot = (): void => {
      const page = document.documentElement;
      if (page.scrollHeight > page.clientHeight) {
        const under = bar.getBoundingClientRect().bottom - page.clientHeight;
        window.scrollTo({ top: Math.max(0, window.scrollY + under), left: 0 });
      }
    };
    showFoot();
    window.addEventListener("resize", showFoot);
    const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(showFoot);
    // What lies over the bar moves it as its own size changes: the film's box, when the film ends.
    for (const above of [bar, ...laidBefore(bar)]) {
      sizes?.observe(above);
    }
    return () => {
      window.removeEventListener("resize", showFoot);
      sizes?.disconnect();
    };
  }, [barRef]);
}

/** Takes Down on the video into the bar, to play, as a television's overlay opens on play. */
export function useDownFromTheFilm(
  videoRef: RefObject<HTMLVideoElement | null>,
  playRef: RefObject<HTMLButtonElement | null>,
): void {
  useCommands(
    "document",
    (detail, event) => {
      if (detail.command === "down" && document.activeElement === videoRef.current) {
        event.preventDefault();
        focusWithTheBrowsersRing(playRef.current);
      }
    },
    { isCapture: true },
  );
}

/**
 * Whether a double click may be a mouse's: a browser makes it a MouseEvent with no pointerType, so
 * it is the mouse's unless a finger or a pen was on the screen just before, or it says another
 * pointer made it.
 */
function isAMousesDoubleClick(event: MouseEvent, touches: TouchClock): boolean {
  const isOtherPointer = "pointerType" in event && event.pointerType !== "mouse";
  return !isOtherPointer && !touches.isATouchsClick(event);
}

/**
 * Makes the video a stop for the arrows and Tab, as the browser's own controls made it, and answers
 * a mouse's click on it by playing or pausing, a mouse's double click by full screen, where isOn
 * (D407 §9, narrowed to a mouse as D415 §4 has it). A finger's or a pen's never does either: the
 * click a tap makes, whatever pointerType it carries, is left to the overlay's taps (D415), and one
 * known to be no mouse's does nothing (the owner, 2026-11-13: half the phone's taps paused).
 */
export function usePressesOnTheFilm(
  videoRef: RefObject<HTMLVideoElement | null>,
  isOn: boolean,
): void {
  useEffect(() => {
    const video = videoRef.current;
    if (video === null || !isOn) {
      return undefined;
    }
    video.tabIndex = 0;
    const touches = new TouchClock();
    const clicked = (event: MouseEvent): void => {
      if (isAMousesClick(event, touches)) {
        answerPlayerCommand(video, "playPause");
      }
    };
    const doubleClicked = (event: MouseEvent): void => {
      if (isAMousesDoubleClick(event, touches)) {
        toggleFullScreen(video.closest(".film-player__stage"), document);
      }
    };
    for (const name of touchClockEvents) {
      document.addEventListener(name, touches.heard, { capture: true, passive: true });
    }
    video.addEventListener("click", clicked);
    video.addEventListener("dblclick", doubleClicked);
    return () => {
      for (const name of touchClockEvents) {
        document.removeEventListener(name, touches.heard, { capture: true });
      }
      video.removeEventListener("click", clicked);
      video.removeEventListener("dblclick", doubleClicked);
    };
  }, [videoRef, isOn]);
}

/**
 * Puts the stage the film's video is in full screen as the player opens, where it is asked to (a
 * television's player), the video first keeping the press for its start (keepThePressForTheStart);
 * where the browser refuses, it fills the window (fillTheScreen).
 */
export function useFullscreenStage(
  videoRef: RefObject<HTMLVideoElement | null>,
  isAsked: boolean,
): void {
  useEffect(() => {
    const video = videoRef.current;
    const stage = video?.closest(".film-player__stage");
    if (isAsked && video !== null && stage instanceof HTMLElement) {
      keepThePressForTheStart(video);
      fillTheScreen(stage, document, true);
    }
  }, [videoRef, isAsked]);
}
