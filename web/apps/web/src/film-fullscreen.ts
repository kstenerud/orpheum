// SPDX-License-Identifier: MPL-2.0

import { useEffect, type RefObject } from "react";

import {
  isBrowserFullscreen,
  screenOrientationOf,
  thisBrowserWindow,
} from "./device-description.ts";
import { layoutNow } from "./layout-decision.ts";

/** The class that has a player's stage fill the browser's window where full screen was refused. */
export const fillsWindowClass = "film-player__stage--fills-window";

/** Who follows whether a stage fills the window (followFillsWindow). */
const fillListeners = new Set<() => void>();

/**
 * Has a player's stage fill the window, or no longer, and tells whoever follows it (useIsFullScreen):
 * the one way the fills-window class is set, so what follows it never misses a change.
 */
export function setFillsWindow(stage: Element, isFilling: boolean): void {
  if (stage.classList.contains(fillsWindowClass) === isFilling) {
    return;
  }
  // A stage the page keeps filling the window (keepFillingTheWindow) fills it until the page lets go.
  if (!isFilling && stage.hasAttribute(keptFillingAttribute)) {
    return;
  }
  stage.classList.toggle(fillsWindowClass, isFilling);
  for (const listener of fillListeners) {
    listener();
  }
}

/** The attribute of a stage its page keeps filling the window (keepFillingTheWindow). */
const keptFillingAttribute = "data-fills-window-kept";

/**
 * Has a player's stage fill the window for as long as its page wants it, whatever full screen does:
 * a television's Play page's player is the whole window (D418 §1), its controls over the picture,
 * so leaving the browser's full screen (a Fire TV's Back) leaves the film filling the window, never
 * the page under it; a stand-in's between two Play pages too (play-window-held.tsx). Returns the letting go,
 * which the stage's page calls as it goes.
 */
export function keepFillingTheWindow(stage: Element): () => void {
  stage.setAttribute(keptFillingAttribute, "");
  setFillsWindow(stage, true);
  return () => {
    stage.removeAttribute(keptFillingAttribute);
    setFillsWindow(stage, false);
  };
}

/**
 * The attribute of a stage whose full screen is the whole page's (keepFillingWhileFullScreen), so
 * that it outlives the stage, as a kept one's does (fillTheScreen).
 */
const pageFullScreenAttribute = "data-full-screen-is-the-page";

/**
 * Has a player's stage fill the window while the page is full screen, and go back into the page,
 * under its top bar, as full screen ends (D555 §9: the top bar shows when the page is not full
 * screen; the stage fills the window only in full screen). Its full screen is asked of the whole
 * page (fillTheScreen), which outlives the stage: the Play page's next or previous episode is a new
 * stage, full screen still. A stage drawn while another fills the window (the page it replaces, or
 * its stand-in, play-window-held.tsx) fills it too, the browser having refused full screen, so the
 * stand-in lets go. Returns the stopping, which the stage's page calls as it goes.
 */
function keepFillingWhileFullScreen(stage: Element, page: Document): () => void {
  stage.setAttribute(pageFullScreenAttribute, "");
  let letGo: (() => void) | undefined;
  const follow = (): void => {
    if (page.fullscreenElement instanceof Element) {
      letGo ??= keepFillingTheWindow(stage);
      return;
    }
    letGo?.();
    letGo = undefined;
  };
  if (isAStageFillingTheWindow(page, stage) && !(page.fullscreenElement instanceof Element)) {
    setFillsWindow(stage, true);
  }
  follow();
  page.addEventListener("fullscreenchange", follow);
  return () => {
    page.removeEventListener("fullscreenchange", follow);
    stage.removeAttribute(pageFullScreenAttribute);
    letGo?.();
    setFillsWindow(stage, false);
  };
}

/** Follows a stage's filling the window or no longer (setFillsWindow); returns the stopping. */
export function followFillsWindow(listener: () => void): () => void {
  fillListeners.add(listener);
  return () => {
    fillListeners.delete(listener);
  };
}

/**
 * Whether a player's stage on the page fills the window, where full screen was refused; besides
 * given, one other than it.
 */
export function isAStageFillingTheWindow(page: Document, besides?: Element): boolean {
  return [...page.querySelectorAll(`.${fillsWindowClass}`)].some((stage) => stage !== besides);
}

/**
 * Puts a player's stage full screen, as a film opens on a television or in a browser that is itself
 * full screen; where the browser refuses, the stage fills the window instead, which in a browser
 * already full screen looks the same. Safari refuses a request not made in the press itself, and
 * the player opens a moment after the press that opened it (the owner's Mac, 2026-10-25: Safari full
 * screen, the film did not fill it), and may not answer at all, so a request unanswered in time
 * counts as refused. A stage its page keeps filling the window (keepFillingTheWindow), or filling
 * it while full screen (keepFillingWhileFullScreen), puts the whole page full screen instead, which looks the same and outlives the stage: the Play page's next or
 * previous episode is the page drawn again, a new stage in place of the one full screen, which the
 * browser left as it went (the owner, 2026-11-05: "Pressing next or previous episode while in
 * fullscreen removes fullscreen"), and full screen asked again as the new stage shows, no press
 * behind it, is refused. The page stays, as a cast's receiver's does (askPageFullScreen). A player
 * put full screen as it opens (isOpening) is one of those, and asks the page whatever its stage says
 * yet: its page marks the stage an effect later than the player asks, and the stage asked instead
 * was taken away by Up next's press, the next player's stage put full screen in the same press, and
 * a Fire TV's Silk, leaving full screen a moment after, was heard as the remote's Back, which left
 * the film for its title's page (the owner, production, 2026-11-28).
 */
export function fillTheScreen(stage: HTMLElement, document: Document, isOpening = false): void {
  if (document.fullscreenElement instanceof Element || pagesAskedFullScreen.has(document)) {
    return;
  }
  const fillWindow = (): void => {
    setFillsWindow(stage, true);
  };
  const isThePage =
    isOpening ||
    stage.hasAttribute(keptFillingAttribute) ||
    stage.hasAttribute(pageFullScreenAttribute);
  const asked = isThePage ? document.documentElement : stage;
  if (typeof asked.requestFullscreen !== "function") {
    fillWindow();
    return;
  }
  asked.requestFullscreen().then(() => {
    turnToTheFilm(stage, document);
  }, fillWindow);
  // A browser that neither grants nor refuses in time is taken to have refused. The answer is read
  // without the page's globals, which a page torn down before the wait ends no longer has.
  setTimeout(() => {
    if ((document.fullscreenElement ?? null) === null) {
      fillWindow();
    }
  }, fullscreenAnswerWithinMs);
}

/**
 * Turns the screen to landscape as a stage goes full screen, unless its film is taller than wide, and
 * lets it turn freely again as full screen ends (D801): Chrome on Android leaves a phone upright in
 * full screen, where Firefox turns it (idiosyncrasies.md). A browser that will not turn its screen (a
 * computer's, a television's) refuses, and the screen stays as it is.
 */
function turnToTheFilm(stage: HTMLElement, page: Document): void {
  const orientation = screenOrientationOf();
  const video = stage.querySelector("video");
  if (orientation === undefined || (video !== null && video.videoHeight > video.videoWidth)) {
    return;
  }
  const letGoAtTheEnd = (): void => {
    if (page.fullscreenElement instanceof Element) {
      return;
    }
    page.removeEventListener("fullscreenchange", letGoAtTheEnd);
    try {
      orientation.unlock();
    } catch {
      // A browser that never turned the screen has nothing to let go.
    }
  };
  page.addEventListener("fullscreenchange", letGoAtTheEnd);
  orientation.lock("landscape").catch(() => undefined);
}

/**
 * A full-screen button's press, or a double click on the film: out of full screen it puts the
 * player's stage full screen (fillTheScreen), from the press the Fullscreen API needs; in full screen
 * it leaves, as the page's own asking (leaveFullScreenAsked), so a cast's receiver keeps its cast, and
 * the stage goes back into the page, no longer filling the window where the browser once refused full
 * screen: its banner shows again (the owner's S23, 2026-10-30: the button changed nothing). A stage
 * filling the window out of full screen asks for it at the press, which the browser grants (a Fire TV
 * whose player opened out of full screen, 2026-10-27).
 */
export function toggleFullScreen(stage: Element | null | undefined, page: Document): void {
  if (page.fullscreenElement instanceof Element) {
    leaveFullScreenAsked(page);
    if (stage instanceof Element) {
      setFillsWindow(stage, false);
    }
    return;
  }
  if (!(stage instanceof HTMLElement)) {
    return;
  }
  // An iPhone has no element full screen (WebKit bug 206854): its film goes into iOS's own player,
  // which the press allows, rather than filling the window under Safari's bars (the owner, 2026-11-01).
  const video = stage.querySelector("video");
  if (video !== null && isFullScreenTheVideosOwn(stage, video)) {
    video.webkitEnterFullscreen();
    return;
  }
  // In a window that already fills the screen the player fills the window, and asks the browser for
  // no full screen, whose Esc would take the film out of it instead of going Back (D862 §2).
  if (isTheWindowTheScreen() && !stage.hasAttribute(keptFillingAttribute)) {
    setFillsWindow(stage, !stage.classList.contains(fillsWindowClass));
    return;
  }
  fillTheScreen(stage, page);
}

/**
 * Whether this window already fills the screen, as by F11 or a Mac's full-screen window, off a
 * television (isBrowserFullscreen), where the Play page fills the window and asks no full screen (D862).
 */
export function isTheWindowTheScreen(): boolean {
  return layoutNow().form !== "television" && isBrowserFullscreen(thisBrowserWindow());
}

/** A video that has its own full screen, as an iPhone's alone does where requestFullscreen is missing. */
interface WebKitVideo {
  readonly webkitEnterFullscreen: () => void;
}

/**
 * Whether the only full screen there is is the video's own, an iPhone's: element has no
 * requestFullscreen (WebKit bug 206854) and the video has iOS's own player (webkitEnterFullscreen).
 */
function isFullScreenTheVideosOwn(
  element: Element,
  video: HTMLVideoElement,
): video is HTMLVideoElement & WebKitVideo {
  return (
    typeof element.requestFullscreen !== "function" &&
    "webkitEnterFullscreen" in video &&
    typeof video.webkitEnterFullscreen === "function"
  );
}

/** The pages that asked for themselves full screen, until the browser answers (askPageFullScreen). */
const pagesAskedFullScreen = new WeakSet<Document>();

/**
 * Asks for the whole page full screen, from a press, and answers whether the browser put it there.
 * Until it answers no player's stage asks for its own (fillTheScreen): a cast's receiver asked as its
 * Use was pressed, the Play page opening at once, and the stage, asked a moment later, became the
 * full-screen element, which the next video's Play page took away, leaving full screen (D364 §3, §5;
 * the cast test, 2026-10-27). The page held full screen across every video of the session.
 */
export async function askPageFullScreen(page: Document): Promise<boolean> {
  pagesAskedFullScreen.add(page);
  try {
    await page.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  } finally {
    pagesAskedFullScreen.delete(page);
  }
}

/** Asks for this page full screen, from a press (askPageFullScreen): for a view, which names no page. */
export function askThisPageFullScreen(): Promise<boolean> {
  return askPageFullScreen(document);
}

/** The pages that asked to leave full screen, until the browser says it changed. */
const leavingAsked = new WeakSet<Document>();

/**
 * Leaves full screen at the page's own asking, which isFullScreenLeaveAsked says until the browser's
 * next fullscreenchange has been heard: an input layer offers Back where the browser leaves full
 * screen unasked (a Fire TV's Back, Escape; input-layer.tsx), and the page's own leaving is not that.
 */
export function leaveFullScreenAsked(page: Document): void {
  leavingAsked.add(page);
  const forget = (): void => {
    leavingAsked.delete(page);
  };
  page.addEventListener("fullscreenchange", forget, { once: true });
  page.exitFullscreen().catch(() => {
    page.removeEventListener("fullscreenchange", forget);
    forget();
  });
}

/**
 * Leaves full screen, at the page's own asking, as the component calling it is drawn, and again each
 * time isLeft turns true: the cast's remote, a page and no film, which a cast started from full screen
 * leaves it for (D440 §5), and any screen but a film's, which Play's ‹ or a link leads to (the owner,
 * 2026-11-14: a person's page full screen on the phone). The Play page's player puts the whole page
 * full screen (fillTheScreen, keepFillingTheWindow) so that it outlives one Play page for the next
 * (VQ267), and so it outlives the player for any other page too unless left.
 */
export function useLeavesFullScreen(isLeft = true): void {
  useEffect(() => {
    if (isLeft && document.fullscreenElement instanceof Element) {
      leaveFullScreenAsked(document);
    }
  }, [isLeft]);
}

/** Whether the full screen being left now is one the page asked to leave (leaveFullScreenAsked). */
export function isFullScreenLeaveAsked(page: Document): boolean {
  return leavingAsked.has(page);
}

/**
 * How long a browser may take to put the stage full screen before it fills the window instead, in
 * milliseconds: a full-screen change takes a fraction of a second. A justified constant.
 */
export const fullscreenAnswerWithinMs = 1000;

/**
 * Has the stage fill the window only while the page is full screen, the top bar showing out of it
 * (D555 §9); a television's always (D418 §1): a Fire TV's Back leaves full screen unasked (D407 §7)
 * and must leave the film filling the window, hiding the controls, else leaving the film.
 * The Play page's, whoever plays: a person alone, a host, a guest (D555 §8). isAlwaysFilling: the
 * device fills the window whatever the browser's full screen, a television or a phone on its side
 * (R58), whose browser puts nothing full screen unasked by a press.
 */
export function useStageFillingAsTheDeviceHasIt(
  video: HTMLVideoElement | null,
  isAlwaysFilling: boolean,
): void {
  useEffect(() => fillStageAsTheDeviceHasIt(video, isAlwaysFilling), [video, isAlwaysFilling]);
}

/** useStageFillingAsTheDeviceHasIt for a piece over the film, given the video's ref. */
export function useStageFillingFromTheVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  isTelevision: boolean,
): void {
  useEffect(
    () => fillStageAsTheDeviceHasIt(videoRef.current, isTelevision),
    [videoRef, isTelevision],
  );
}

/** Starts the video's stage filling as the device has it; answers how to stop. */
function fillStageAsTheDeviceHasIt(
  video: HTMLVideoElement | null,
  isAlwaysFilling: boolean,
): (() => void) | undefined {
  const stage = video?.closest(".film-player__stage");
  if (!(stage instanceof HTMLElement)) {
    return undefined;
  }
  return isAlwaysFilling
    ? keepFillingTheWindow(stage)
    : keepFillingWhileFullScreen(stage, document);
}
