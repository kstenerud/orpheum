// SPDX-License-Identifier: MPL-2.0

import "./page-controls.css";
import "./play-words.ts";

import type { SkippedStretch } from "@orpheum/player";
import { useEffect, useLayoutEffect, useRef, useState, type JSX, type RefObject } from "react";
import { createPortal } from "react-dom";

import { ChromecastConnectingOverTheFilm } from "./chromecast-connecting.tsx";
import { ConvenienceArea, EndsAt, leftMsOf, type OfferPiece } from "./convenience-area.tsx";
import { useEndsPlace } from "./ends-place.tsx";
import { fillTheScreen, toggleFullScreen } from "./film-fullscreen.ts";
import { keepThePressForTheStart } from "./start-refused.ts";
import type { FilmParts } from "./film-player.tsx";
import { useCommands } from "./input-layer.tsx";
import { OverlayUp } from "./play-up.tsx";
import { answerPlayerCommand, usePlayersControls } from "./player-commands.ts";
import { TargetMenus } from "./target-menus.tsx";
import { useVideoTarget, type SequenceMoves } from "./player-controls.tsx";
import { PlayerOverlay, useControlsShown } from "./player-overlay.tsx";
import { isAMousesClick, TouchClock, touchClockEvents } from "./player-taps.ts";
import { SkippedPopUp, SkippedSign, useSkippedStretches } from "./skipped-parts.tsx";
import { PadMenus, PadTimeline, RemotePad } from "./remote-pad.tsx";
import { isOnTelevision } from "./input-mode.ts";
import { useHasControlsOverThePicture } from "./upright.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

/** What the player's controls draw beside the film's own parts: the offer, previous and next. */
interface ControlsGiven {
  /** The offer, Up next or Still watching (convenience-area.tsx). */
  readonly offer?: OfferPiece | undefined;
  /** What previous and next play, each shown only where given (D407 §2). */
  readonly moves?: SequenceMoves | undefined;
}

/**
 * The player's own controls over the film, every device's (D369 §2): the overlay (D407 §1, §5) in
 * full screen, on a device on its side and on a computer, and nothing on a device held upright out
 * of full screen, the controls then lying under the film (PageControls; D555 §8).
 * shouldOpenFullScreen puts the stage full screen as the player opens, as a television's player is,
 * filling the window where the browser refuses; hasPressesOnTheFilm has a mouse's click on the film
 * play or pause it and its double click put it full screen or leave (the two clicks' play and pause
 * undoing each other), a finger's never (usePressesOnTheFilm). Over the film too, in and out of
 * full screen, the Pill that tells a long stretch skipped, or the dialog that the film cannot go on
 * (SkippedPopUp), and a Google Cast device being connected, with Cancel (D570 §2). The switch is made in the Play page's pieces, not in the film player's stage,
 * which Watch Together's guest shares (the plan's §6 audit).
 */
export function OverTheFilm(
  props: FilmParts &
    ControlsGiven & {
      readonly shouldOpenFullScreen?: boolean | undefined;
      readonly hasPressesOnTheFilm?: boolean | undefined;
    },
): JSX.Element | null {
  const { shouldOpenFullScreen, hasPressesOnTheFilm, offer, moves, ...film } = props;
  const isOver = useHasControlsOverThePicture();
  useFullscreenStage(film.videoRef, shouldOpenFullScreen === true);
  usePressesOnTheFilm(film.videoRef, hasPressesOnTheFilm === true);
  return (
    <>
      {isOver ? <PlayerOverlay {...film} offer={offer} moves={moves} /> : null}
      <SkippedPopUp videoRef={film.videoRef} />
      <ChromecastConnectingOverTheFilm />
    </>
  );
}

/**
 * The player's controls under the film on a device held upright out of full screen (D555 §8,
 * D407 §9): nothing is drawn over the video then. As full screen ends unasked (a Fire TV's Back, a
 * computer's Escape, which the page never hears), focus goes to play, from where ⤢ returns and the
 * next Back goes to the film's page (D407 §7). In full screen, nothing: the overlay is the controls.
 * The stretches the player skipped are heard here, drawn or not, so the bar's sign names each.
 */
export function PageControls(props: FilmParts & ControlsGiven): JSX.Element | null {
  const { offer, moves, ...film } = props;
  const isOver = useHasControlsOverThePicture();
  const playRef = useRef<HTMLButtonElement>(null);
  usePlayFocusedAsFullScreenEnds(isOver, playRef);
  const skipped = useSkippedStretches(film.videoRef);
  return isOver ? null : (
    <ControlsBar film={film} offer={offer} moves={moves} playRef={playRef} skipped={skipped} />
  );
}

/** Focuses play in playRef as the overlay ends (full screen left), once the bar under is drawn. */
function usePlayFocusedAsFullScreenEnds(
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
function usePageAtItsFoot(barRef: RefObject<HTMLDivElement | null>): void {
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

/** A menu of the bar's opening or closing holds nothing: the bar under the film never hides. */
const noMenuHeld = (): void => undefined;

/**
 * The controls under the film held upright (the owner, 2026-11-26: "the layout in portrait for local
 * playback" is the remote's 3×3 pad): the timeline with the time under it; the pad, its buttons those
 * the device shows (controlsShown) and can press now, no volume's row, a phone's level its own
 * (D555 §10); the menus' row, end-aligned, its menus those the device shows and ⤢ last; then the
 * offers as ordinary buttons, Up next or Still watching (convenience-area.tsx), after a television's
 * ‹, its one way up; when the film ends under the page's heading (EndsUnderTheHeading), or among the
 * offers where the page leaves no place for it (a Watch Together guest's). Always shown. The video is a
 * stop for the arrows and Tab, where Left and Right seek and OK and Space play and pause
 * (player-commands.ts), and Down goes into the pad, to play.
 */
function ControlsBar(props: {
  readonly film: FilmParts;
  readonly offer: OfferPiece | undefined;
  readonly moves: SequenceMoves | undefined;
  readonly playRef: RefObject<HTMLButtonElement | null>;
  /** The stretches the player stepped over in this viewing, told by a sign in the bar. */
  readonly skipped: readonly SkippedStretch[];
}): JSX.Element {
  const { film, offer, moves, playRef, skipped } = props;
  const { videoRef } = film;
  const barRef = useRef<HTMLDivElement>(null);
  const source = useVideoTarget(videoRef);
  const isTv = isOnTelevision();
  const shown = useControlsShown(isTv, moves);
  usePlayersControls(barRef, videoRef);
  useDownFromTheFilm(videoRef, playRef);
  usePageAtItsFoot(barRef);
  const endsPlace = useEndsPlace();
  return (
    <div ref={barRef} className="page-controls" data-focus-container="" data-player-controls="">
      <PadTimeline source={source} isDisabled={!source.isReady} hasArrowsAsCommands />
      <RemotePad
        source={source}
        moves={moves}
        shown={shown}
        sound={undefined}
        isDisabled={!source.isReady}
        isSoundDisabled={false}
        playRef={playRef}
      />
      <PadMenus
        menus={<TargetMenus target={source} shown={shown} onOpenChange={noMenuHeld} />}
        fullScreenOf={shown.includes("fullScreen") ? videoRef : undefined}
      />
      <BarOffers
        film={film}
        offer={offer}
        skipped={skipped}
        isTv={isTv}
        ends={endsPlace === null ? { leftMs: leftMsOf(source) } : undefined}
      />
      {endsPlace === null
        ? null
        : createPortal(<EndsAt leftMs={leftMsOf(source)} isShown />, endsPlace)}
    </div>
  );
}

/**
 * The bar's end: the warning sign of what was skipped (SkippedSign), a television's ‹, and the
 * offers as ordinary buttons (ConvenienceArea).
 */
function BarOffers(props: {
  readonly film: FilmParts;
  readonly offer: OfferPiece | undefined;
  readonly skipped: readonly SkippedStretch[];
  readonly isTv: boolean;
  /** When the film ends, drawn here where the page's heading leaves no place for it (a guest's). */
  readonly ends: { readonly leftMs: number | undefined } | undefined;
}): JSX.Element {
  const areaRef = useRef<HTMLDivElement>(null);
  const [hasOffer, setHasOffer] = useState(false);
  return (
    <div className="page-controls__offers">
      <SkippedSign stretches={props.skipped} />
      {props.isTv ? <OverlayUp /> : null}
      {/* Back is left to the page, which it leaves for the film's (D407 §7). */}
      <ConvenienceArea
        film={props.film}
        offer={props.offer}
        hasOffer={hasOffer}
        isOverlayFull
        onOffered={setHasOffer}
        ends={props.ends}
        areaRef={areaRef}
      />
    </div>
  );
}

/** Takes Down on the video into the bar, to play, as a television's overlay opens on play. */
function useDownFromTheFilm(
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
function usePressesOnTheFilm(videoRef: RefObject<HTMLVideoElement | null>, isOn: boolean): void {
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
function useFullscreenStage(videoRef: RefObject<HTMLVideoElement | null>, isAsked: boolean): void {
  useEffect(() => {
    const video = videoRef.current;
    const stage = video?.closest(".film-player__stage");
    if (isAsked && video !== null && stage instanceof HTMLElement) {
      keepThePressForTheStart(video);
      fillTheScreen(stage, document, true);
    }
  }, [videoRef, isAsked]);
}
