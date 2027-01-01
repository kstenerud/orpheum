// SPDX-License-Identifier: MPL-2.0

import type { HandheldSigns } from "@orpheum/player/without-hls";
import { fireTvPattern, isFireTv } from "@orpheum/sdk-web";
import { useSyncExternalStore } from "react";

import { caretOf } from "./focus-own-arrows.ts";

/*
 * What this device is, as reality has it, and nothing the interface makes of it (D914 §1; D912 §1
 * before): its kind, how the person presses it, how it is held and its window's size, one
 * description read here alone, kept as any of it changes. The interface's choices made from it are
 * layout-decision.ts's, which alone reads the description (D914 §2). The browser's family, Android,
 * a Fire TV, its own full screen, is read here too, for what only a browser's family decides. No
 * other file reads the user agent's words for a device, the pointer's queries, the touch points or
 * the window's breakpoints (device-description.test.ts holds every source to it).
 */

/** How the person presses: a remote's arrows and OK, a finger, or a mouse (or a trackpad). */
export type InputMode = "remote" | "touch" | "mouse";

/**
 * What kind of device this is: a television's or a streaming stick's, a phone, a tablet, or a
 * computer.
 */
type DeviceKind = "television" | "phone" | "tablet" | "computer";

/** This device as reality has it (D914 §1), the one description the interface decides from. */
export interface DeviceDescription {
  readonly kind: DeviceKind;
  readonly input: InputMode;
  /** Held upright: a phone's or a tablet's screen turned upright (isUpright); never a computer's. */
  readonly isUpright: boolean;
  /** The window as narrow as a phone's, under 600 px. */
  readonly isNarrow: boolean;
  /** The window as short as a phone's on its side, under 500 px, a keyboard's shrinking left out. */
  readonly isShort: boolean;
}

/** What the description is made of, as the browser gives it; a test's names its own. */
interface DeviceFacts {
  /** The user agent names a television (isTelevision). */
  readonly isNamedTelevision: boolean;
  /** No pointer of any kind: `(any-pointer: none)`. */
  readonly hasNoPointer: boolean;
  readonly touchPoints: number;
  /** The main pointer is a finger's, a coarse one. */
  readonly isCoarse: boolean;
  /** The screen's short side in CSS px. */
  readonly screenShortSide: number;
  readonly isScreenUpright: boolean;
  readonly isNarrow: boolean;
  readonly isShort: boolean;
}

/** The short side under which a device pressed by finger is a phone, in CSS px. */
const tabletShortSide = 600;

/**
 * The device the facts describe. A television by its user agent, or by having no pointer and no
 * touch, which only a remote drives (D912 §2): Chrome sideloaded onto an NVIDIA Shield asks for
 * desktop sites and names no television (a beta tester, 2027-01-01). Else a computer by a main
 * pointer that is no finger's, else a phone by a screen whose short side is under 600 px, else a
 * tablet. Pressed by its remote on a television, else by a finger or a mouse as its main pointer is.
 */
function deviceOf(facts: DeviceFacts): DeviceDescription {
  const kind = kindOf(facts);
  const input = inputOf(kind, facts);
  return {
    kind,
    input,
    isUpright: input === "touch" && facts.isScreenUpright,
    isNarrow: facts.isNarrow,
    isShort: facts.isShort,
  };
}

function inputOf(kind: DeviceKind, facts: DeviceFacts): InputMode {
  if (kind === "television") {
    return "remote";
  }
  return facts.isCoarse ? "touch" : "mouse";
}

function kindOf(facts: DeviceFacts): DeviceKind {
  if (facts.isNamedTelevision || (facts.hasNoPointer && !(facts.touchPoints > 0))) {
    return "television";
  }
  if (!facts.isCoarse) {
    return "computer";
  }
  return facts.screenShortSide < tabletShortSide ? "phone" : "tablet";
}

/** The facts as this browser gives them now, read as they are asked, so a test's stubs are heard. */
function factsNow(): DeviceFacts {
  // No screen in a test with no document, whatever the types say; a short side of none is a phone's.
  const here: { readonly screen?: Screen } = globalThis;
  const screenShortSide = Math.min(here.screen?.width ?? 0, here.screen?.height ?? 0);
  return {
    isNamedTelevision: isTelevision(globalThis.navigator.userAgent),
    hasNoPointer: matchesMedia(noPointerQuery),
    touchPoints: touchPointsHere(),
    // A window upright under a finger (uprightQuery) is pressed by one, whichever query says so.
    isCoarse: matchesMedia(touchPointerQuery) || matchesMedia(uprightQuery),
    screenShortSide,
    isScreenUpright: isScreenUpright(),
    isNarrow: matchesMedia(narrowQuery),
    isShort: isShortWindow(),
  };
}

/** This device now (deviceOf), for code that is no drawing; a drawing asks useDevice. */
export function deviceNow(): DeviceDescription {
  return deviceOf(factsNow());
}

/** The last description handed to a drawing, kept while nothing in it changed. */
let lastDevice: DeviceDescription | undefined;

/**
 * This device now, the same object while nothing in it changed, as useSyncExternalStore asks of a
 * snapshot.
 */
function deviceSnapshot(): DeviceDescription {
  const now = deviceNow();
  if (lastDevice === undefined || !isSameDevice(lastDevice, now)) {
    lastDevice = now;
  }
  return lastDevice;
}

/** Whether two descriptions say the same of the device. */
function isSameDevice(one: DeviceDescription, other: DeviceDescription): boolean {
  return (
    one.kind === other.kind &&
    one.input === other.input &&
    one.isUpright === other.isUpright &&
    one.isNarrow === other.isNarrow &&
    one.isShort === other.isShort
  );
}

/**
 * This device (deviceNow), drawn again as any of it changes: a window dragged narrow or short, a
 * phone turned, a pointer come or gone. Drawn to a string, as a test draws a page, it answers as it
 * does in a window.
 */
export function useDevice(): DeviceDescription {
  return useSyncExternalStore(watchDevice, deviceSnapshot, deviceSnapshot);
}

/**
 * Tells changed as anything the description is read from may have changed: the pointers, how the
 * screen is turned, the window's width and height, and focus leaving a field, where a height that
 * changed under its keyboard is read again (isShortWindow). Returns the stopping.
 */
export function watchDevice(changed: () => void): () => void {
  const stops = [
    watchQuery(touchPointerQuery, changed),
    watchQuery(noPointerQuery, changed),
    watchQuery(narrowQuery, changed),
    watchQuery(shortQuery, changed),
    watchScreenTurned(changed),
  ];
  if (typeof document !== "undefined") {
    document.addEventListener("focusout", changed);
  }
  return () => {
    for (const stop of stops) {
      stop();
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("focusout", changed);
    }
  };
}

/**
 * A phone's width, under 600 pixels: a justified constant, the one place the width is written
 * (D734 §1).
 */
const narrowQuery = "(max-width: 599px)";

/**
 * A window too short to be anything but a phone on its side: under 500 px tall, where a tablet on
 * its side has 600 at least. A justified constant, the lead's (D722 §9's "phone, upright and on its
 * side").
 */
const shortQuery = "(max-height: 499px)";

/** The window's shortness as last read with no text field focused, which a keyboard leaves alone. */
let wasShortWithoutKeyboard: boolean | undefined;

/**
 * Whether the window is as short as a phone's on its side now; false where the page cannot ask. Not
 * while a text field has focus: its keyboard shrinks the window (D566), and a television's, TV Bro's
 * on the owner's TCL, took a 540-pixel window under 500, so the frame laid its pages out again as a
 * phone's, the field went with them and its keyboard closed, and Advanced settings asked again
 * (the owner, 2026-12-25). The reading from before the field took focus holds until it leaves.
 */
function isShortWindow(): boolean {
  // No focus to ask of a page with no document, nor of a stand-in document with no elements' kinds.
  const hasFocus = typeof document !== "undefined" && typeof HTMLTextAreaElement !== "undefined";
  const focused = hasFocus ? document.activeElement : null;
  const isTyping = focused !== null && caretOf(focused) !== undefined;
  if (!isTyping || wasShortWithoutKeyboard === undefined) {
    wasShortWithoutKeyboard = matchesMedia(shortQuery);
  }
  return wasShortWithoutKeyboard;
}

/**
 * The media query of a device with no pointer of any kind, pressed by keys alone, as a television's
 * remote presses it.
 */
const noPointerQuery = "(any-pointer: none)";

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

/**
 * A finger's pointer, a coarse one: a justified constant, a media query; exported for a test's fake
 * of a finger's device (test-play-page.ts heldByAFinger), which must not write it itself.
 */
export const touchPointerQuery = "(pointer: coarse)";

/** A mouse's or a trackpad's pointer, a fine one: a justified constant, a media query. */
const mousePointerQuery = "(pointer: fine)";

/**
 * Tells changed as the page starts or stops matching media; returns the stopping. The one
 * subscription to a media query.
 */
function watchQuery(media: string, changed: () => void): () => void {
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
 * not the device's while a phone's keyboard is up (isScreenUpright). A justified constant, a media
 * query.
 */
export const uprightQuery = "(orientation: portrait) and (pointer: coarse)";

/** How the browser says its screen is turned (the Screen Orientation API), where it says. */
export function screenOrientationOf(): ScreenOrientation | undefined {
  // Undefined in Safari before 16.4 and in a test's document, whatever its types say; a test with no
  // document has no screen at all.
  const here: { readonly screen?: { readonly orientation?: ScreenOrientation } } = globalThis;
  return here.screen?.orientation;
}

/**
 * Whether the screen is turned upright now, or, where the browser does not say how its screen is
 * turned, its window is upright under a finger (uprightQuery). Not the window's shape where the
 * screen's is known: a phone's keyboard shrinks the window (D566), and an upright phone's window
 * under its keyboard is wider than tall, so the window's orientation turned the player's controls
 * over the film and back as the keyboard opened, and the dialog a field had opened went with the
 * menus it was drawn from (idiosyncrasies.md: a phone's keyboard turns the page's orientation).
 */
function isScreenUpright(): boolean {
  const orientation = screenOrientationOf();
  if (orientation === undefined) {
    return matchesMedia(uprightQuery);
  }
  return orientation.type.startsWith("portrait");
}

/** Tells changed as the screen turns upright or on its side. */
function watchScreenTurned(changed: () => void): () => void {
  const orientation = screenOrientationOf();
  if (orientation === undefined) {
    return watchQuery(uprightQuery, changed);
  }
  orientation.addEventListener("change", changed);
  return () => {
    orientation.removeEventListener("change", changed);
  };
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

/**
 * Whether this browser runs on a television or a streaming stick, by what its user agent says of
 * itself: a Fire TV's (AFT…), Android TV's and Google TV's, a Chromecast's, Samsung's Tizen, LG's
 * webOS, Sony's BRAVIA, and any that names itself a smart TV or HbbTV. There a film plays full
 * screen at once, with the player's own controls a remote can reach (the owner, 2026-10-25: "on a
 * streaming device like the amazon stick [it] should go fullscreen right away. Probably the only
 * place where you wouldn't fullscreen by default would be on a computer"). The user agent given is
 * a test's; the app asks deviceNow.
 */
export function isTelevision(userAgent: string): boolean {
  return televisionPattern.test(userAgent);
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
