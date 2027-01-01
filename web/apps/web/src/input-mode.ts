// SPDX-License-Identifier: MPL-2.0

import type { HandheldSigns } from "@orpheum/player/without-hls";
import { fireTvPattern, isFireTv } from "@orpheum/sdk-web";
import { useSyncExternalStore } from "react";

/*
 * The one source of how the person presses (interface rule 12, D538): a remote's d-pad, a finger or
 * a mouse. A single television flag stands for the d-pad, read here alone: from the user agent, or
 * from a device with no pointer and no touch, which only a remote drives (D912); the pointer's media
 * query tells a finger from a mouse. What the device is, a television, Android, a Fire TV, a mouse,
 * touch, is read here alone (D912 §1): components ask this module, never the user agent's words for
 * a device, the pointer's queries or the touch points themselves (input-mode.test.ts holds every
 * source to it), and a stylesheet reads the answer on the document's root (device-on-root.ts).
 */

/** How the person presses: a remote's arrows and OK, a finger, or a mouse (or a trackpad). */
export type InputMode = "remote" | "touch" | "mouse";

/**
 * Whether this browser runs on a television or a streaming stick, by what its user agent says of
 * itself: a Fire TV's (AFT…), Android TV's and Google TV's, a Chromecast's, Samsung's Tizen, LG's
 * webOS, Sony's BRAVIA, and any that names itself a smart TV or HbbTV. There a film plays full
 * screen at once, with the player's own controls a remote can reach (the owner, 2026-10-25: "on a
 * streaming device like the amazon stick [it] should go fullscreen right away. Probably the only
 * place where you wouldn't fullscreen by default would be on a computer"). The user agent given is
 * a test's; the app asks isOnTelevision.
 */
export function isTelevision(userAgent: string): boolean {
  return televisionPattern.test(userAgent);
}

/**
 * Whether this device is a television's, its remote's d-pad what presses, read as it is asked, so a
 * test that names a television's is heard: its user agent says so (isTelevision), or it has no
 * pointer and no touch at all (isDrivenByARemote).
 */
export function isOnTelevision(): boolean {
  return isTelevision(globalThis.navigator.userAgent) || isDrivenByARemote();
}

/**
 * The media query of a device with no pointer of any kind, pressed by keys alone, as a television's
 * remote presses it.
 */
const noPointerQuery = "(any-pointer: none)";

/**
 * Whether the device has no pointer and no touch, so a remote is what presses it (D912): Chrome
 * sideloaded onto an NVIDIA Shield, which offers no browser, is the phone's and tablet's, asks for
 * desktop sites on a screen that large and names no television in its user agent, so the page took
 * it for a computer: the desktop's pages, and its remote's D-pad unheard (a beta tester, 2027-01-01).
 * A computer with a keyboard alone is taken for a television too, which the owner accepted (D912).
 */
function isDrivenByARemote(): boolean {
  return matchesMedia(noPointerQuery) && !(touchPointsHere() > 0);
}

/**
 * How many points at once the device's screen takes touch at (the browser's maxTouchPoints), none on
 * a computer without a touch screen and on a television.
 */
export function touchPointsHere(): number {
  return globalThis.navigator.maxTouchPoints;
}

/** This device's signs of a handheld, a phone or a tablet: its touch points and its main pointer. */
export function handheldSignsHere(): HandheldSigns {
  return {
    maxTouchPoints: touchPointsHere(),
    matchMedia: (query: string) => globalThis.matchMedia(query),
  };
}

/** The user agent's mark of Android, a Fire TV's Fire OS among them. */
export const androidPattern: RegExp = /\bAndroid\b/;

/** Whether the user agent is Android's, a Fire TV's Fire OS among them. */
export function isAndroid(userAgent: string): boolean {
  return androidPattern.test(userAgent);
}

/**
 * Whether this browser runs on Android by its user agent (isAndroid): Chromium there gives a remote
 * it has no mapping for as a gamepad, its D-pad at the standard buttons (input-pad-poll.ts).
 */
export function isOnAndroid(): boolean {
  return isAndroid(globalThis.navigator.userAgent);
}

/**
 * Whether the media query matches now, false where the page cannot ask: the one reading of a media
 * query, the pointer's here and the display mode's for installing (app-install.ts).
 */
export function matchesMedia(query: string): boolean {
  return typeof globalThis.matchMedia === "function" && globalThis.matchMedia(query).matches;
}

/** A finger's pointer, a coarse one: a justified constant, a media query. */
const touchPointerQuery = "(pointer: coarse)";

/** A mouse's or a trackpad's pointer, a fine one: a justified constant, a media query. */
const mousePointerQuery = "(pointer: fine)";

/** Whether the device's main pointer is a finger, a phone's or a tablet's: a coarse one. */
export function isTouchPointer(): boolean {
  return matchesMedia(touchPointerQuery);
}

/** Tells changed as the device's main pointer becomes a finger's or stops being one. */
function watchTouchPointer(changed: () => void): () => void {
  return watchQuery(touchPointerQuery, changed);
}

/**
 * Tells changed as the device's pointer changes: its main one becoming a finger's or not, or the
 * last one going, which leaves a remote (isDrivenByARemote).
 */
function watchPointers(changed: () => void): () => void {
  const stopTouch = watchTouchPointer(changed);
  const stopNone = watchQuery(noPointerQuery, changed);
  return () => {
    stopTouch();
    stopNone();
  };
}

/**
 * Whether the device's main pointer is a finger's (isTouchPointer), kept as it changes, for a
 * drawing, which reads nothing that changes behind it (D650 §3); false where the page cannot ask.
 */
export function useIsTouchPointer(): boolean {
  return useSyncExternalStore(watchTouchPointer, isTouchPointer, () => false);
}

/**
 * Tells changed as the page starts or stops matching media; returns the stopping. The one
 * subscription to a media query, a phone's width too (phone-width.ts).
 */
export function watchQuery(media: string, changed: () => void): () => void {
  if (typeof globalThis.matchMedia !== "function") {
    return () => undefined;
  }
  const query = globalThis.matchMedia(media);
  query.addEventListener("change", changed);
  return () => {
    query.removeEventListener("change", changed);
  };
}

/**
 * A phone or a tablet held upright, by its window: taller than wide, pressed by a finger (D555 §8).
 * A computer's window narrowed upright is no phone: its mouse keeps the overlay. Asked only where
 * the browser does not say how its screen is turned (screenOrientationOf): the window's shape is
 * not the device's while a phone's keyboard is up (isUpright). A justified constant, a media query.
 */
export const uprightQuery = "(orientation: portrait) and (pointer: coarse)";

/** How the browser says its screen is turned (the Screen Orientation API), where it says. */
export function screenOrientationOf(): ScreenOrientation | undefined {
  // Undefined in Safari before 16.4 and in a test's document, whatever its types say.
  const screen: { readonly orientation?: ScreenOrientation } = globalThis.screen;
  return screen.orientation;
}

/**
 * Whether the device is held upright now: its screen turned upright, pressed by a finger, or, where
 * the browser does not say how its screen is turned, its window upright (uprightQuery). Not the
 * window's shape where the screen's is known: a phone's keyboard shrinks the window (D566), and an
 * upright phone's window under its keyboard is wider than tall, so the window's orientation turned
 * the player's controls over the film and back as the keyboard opened, and the dialog a field had
 * opened went with the menus it was drawn from (idiosyncrasies.md: a phone's keyboard turns the
 * page's orientation).
 */
function isUpright(): boolean {
  const orientation = screenOrientationOf();
  if (orientation === undefined) {
    return matchesMedia(uprightQuery);
  }
  return isTouchPointer() && orientation.type.startsWith("portrait");
}

/** Tells changed as the device turns upright or on its side, or its pointer changes. */
function watchUpright(changed: () => void): () => void {
  const orientation = screenOrientationOf();
  if (orientation === undefined) {
    return watchQuery(uprightQuery, changed);
  }
  const stopPointer = watchTouchPointer(changed);
  orientation.addEventListener("change", changed);
  return () => {
    stopPointer();
    orientation.removeEventListener("change", changed);
  };
}

/** Whether the device is held upright (uprightQuery), kept as it turns; false where it cannot ask. */
export function useIsUpright(): boolean {
  return useSyncExternalStore(watchUpright, isUpright, () => false);
}

/**
 * How the person presses now: the remote on a television, else a finger where the pointer is
 * coarse, else a mouse.
 */
export function inputModeNow(): InputMode {
  if (isOnTelevision()) {
    return "remote";
  }
  return isTouchPointer() ? "touch" : "mouse";
}

/**
 * How the person presses (inputModeNow), kept as the device's pointer changes, for a drawing, which
 * reads nothing that changes behind it (D650 §3).
 */
export function useInputMode(): InputMode {
  return useSyncExternalStore(watchPointers, inputModeNow, () => "mouse");
}

/** Tells changed as how the person presses may have: the device's pointer changed. */
export function watchInputMode(changed: () => void): () => void {
  return watchPointers(changed);
}

/**
 * Whether a browser runs on a Fire TV by its user agent: the SDK's, which the player sizes its buffer
 * by too.
 */
export { isFireTv };

/** Whether this browser runs on a Fire TV (isFireTv of its user agent). */
export function isOnFireTv(): boolean {
  return isFireTv(globalThis.navigator.userAgent);
}

/** The words a television's or a streaming stick's user agent says of itself. */
const televisionPattern = new RegExp(
  `${fireTvPattern.source}|Android TV|GoogleTV|Google TV|\\bCrKey\\b|Tizen|Web0S|webOS|BRAVIA|SmartTV|SMART-TV|HbbTV|\\bAppleTV\\b`,
  "iu",
);

/** What isBrowserFullscreen reads of a window and its browser. */
export interface BrowserWindow {
  readonly width: number;
  readonly height: number;
  /** The window's own size, its toolbar and frame included. */
  readonly outerWidth: number;
  readonly outerHeight: number;
  /** How far below the screen's top the window starts. */
  readonly top: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
  /** The height of the screen's part a window is given: its menu bar's, its dock's left out. */
  readonly screenAvailableHeight: number;
  /** Whether Chromium says the fullscreen display mode. */
  readonly isFullscreenDisplay: boolean;
  /**
   * Whether the browser is Chromium's (it has navigator.userAgentData), which says its own full
   * screen by the fullscreen display mode and its page then the screen's size, so its window's size
   * tells nothing more; on Android its window is always the screen's, its toolbar within.
   */
  readonly isChromium: boolean;
  /** Whether automation drives the browser (navigator.webdriver), as a test's does. */
  readonly isAutomated: boolean;
  /**
   * Whether its main pointer is a mouse's or a trackpad's (a fine one), as a computer's is. A phone's
   * or a tablet's is a finger, and a television's is a remote, no pointer at all: their browser's
   * window, and its page with its toolbar scrolled away, can be the screen's size full screen or not.
   */
  readonly isMouse: boolean;
}

/**
 * Whether the browser itself is full screen, as by F11 or a Mac's full-screen window, where the page
 * is told nothing: Chromium says it as the fullscreen display mode, and any browser's window then is
 * exactly its screen's size, its page so too in Chromium and Firefox; or Safari's window is below the
 * camera's notch of a Mac that has one (isBelowTheNotch). A maximised window is not: a menu bar or a
 * taskbar keeps part of the screen. A test's browser, whose screen is whatever its window was made,
 * is judged by the display mode alone, as is any browser without a mouse: a phone's or a tablet's,
 * whose browser's window is always its screen's size (the owner's S23, 2026-10-30: every Play page
 * filled the window over the banner), and a television's, whose size said full screen with Chrome's
 * address bar showing (a beta tester's Shield on v0.15.1, 2027-01-01, after its window's size alone
 * was left out for Chromium). Only a computer has a browser full screen of its own, F11's or a Mac's.
 * A film there plays full screen at once, as on a television (the owner, 2026-10-25: "Is there a way
 * to detect if a desktop browser is in fullscreen mode? If so, we should auto-fullscreen").
 */
export function isBrowserFullscreen(browser: BrowserWindow): boolean {
  const isPageScreenSized =
    browser.width === browser.screenWidth && browser.height === browser.screenHeight;
  // Safari's and Firefox's window alone: Chromium's window on Android TV is the screen's size, its
  // address bar showing (a beta tester's Shield, 2027-01-01: the film filled the window under it).
  const isWindowScreenSized =
    !browser.isChromium &&
    ((browser.outerWidth === browser.screenWidth && browser.outerHeight === browser.screenHeight) ||
      isBelowTheNotch(browser));
  const isScreenSized = isPageScreenSized || isWindowScreenSized;
  return browser.isFullscreenDisplay || (isScreenSized && !browser.isAutomated && browser.isMouse);
}

/**
 * Whether the window is Safari's full screen on a Mac with a camera's notch, which puts it under the
 * notch, short of the screen's height (the owner's Mac, 2026-12-26: a window of 1710 by 1073 at 39 px
 * down a screen of 1710 by 1112): the screen's whole width down to its bottom, and taller than the
 * part a window is given, which no window but a full screen's is (the same Mac's window zoomed to
 * fill that part: 1710 by 1072 at 40 px down, all of it).
 */
function isBelowTheNotch(browser: BrowserWindow): boolean {
  return (
    browser.outerWidth === browser.screenWidth &&
    browser.top + browser.outerHeight === browser.screenHeight &&
    browser.outerHeight > browser.screenAvailableHeight
  );
}

/** This window and browser, as isBrowserFullscreen reads them. */
export function thisBrowserWindow(): BrowserWindow {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    outerWidth: window.outerWidth,
    outerHeight: window.outerHeight,
    top: window.screenY,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    screenAvailableHeight: window.screen.availHeight,
    isFullscreenDisplay: window.matchMedia("(display-mode: fullscreen)").matches,
    isChromium: "userAgentData" in navigator,
    isAutomated: navigator.webdriver,
    isMouse: matchesMedia(mousePointerQuery),
  };
}
