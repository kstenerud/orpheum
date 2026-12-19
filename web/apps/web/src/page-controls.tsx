// SPDX-License-Identifier: MPL-2.0

import type { SequenceMoves } from "./player-control.ts";
import "./page-controls.css";
import "./play-words.ts";

import type { SkippedStretch } from "@orpheum/player";
import { use, useRef, useState, type JSX, type RefObject } from "react";
import { createPortal } from "react-dom";

import { ChromecastConnectingOverTheFilm } from "./chromecast-connecting.tsx";
import {
  useDownFromTheFilm,
  useFullscreenStage,
  usePageAtItsFoot,
  usePlayFocusedAsFullScreenEnds,
  usePressesOnTheFilm,
} from "./controls-of-the-film.ts";
import { ConvenienceArea, EndsAt, leftMsOf, type OfferPiece } from "./convenience-area.tsx";
import { useEndsPlace } from "./ends-place.tsx";
import { OverlayUp } from "./play-up.tsx";
import { usePlayersControls } from "./player-commands.ts";
import { TargetMenus } from "./target-menus.tsx";
import { TogetherSignOverTheFilm } from "./together-over-the-film.tsx";
import { PageHasTopBarContext } from "./page-top-bar.ts";
import { useVideoTarget } from "./video-target.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { useControlSet } from "./control-set-here.ts";
import { SkippedPopUp, SkippedSign } from "./skipped-parts.tsx";
import { PadMenus, PadTimeline, RemotePad } from "./remote-pad.tsx";
import { isOnTelevision } from "./input-mode.ts";
import { useHasControlsOverThePicture } from "./upright.ts";
import { useSkippedStretches } from "./skipped-stretches.ts";
import type { FilmParts } from "./film-parts.ts";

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
  const playRef = useRef<HTMLDivElement>(null);
  usePlayFocusedAsFullScreenEnds(isOver, playRef);
  const skipped = useSkippedStretches(film.videoRef);
  return isOver ? null : (
    <ControlsBar film={film} offer={offer} moves={moves} playRef={playRef} skipped={skipped} />
  );
}

/** A menu of the bar's opening or closing holds nothing: the bar under the film never hides. */
const noMenuHeld = (): void => undefined;

/**
 * The controls under the film held upright (the owner, 2026-11-26: "the layout in portrait for local
 * playback" is the remote's 3×3 pad): the timeline with the time under it; the pad, its buttons those
 * the device shows (useControlSet) and can press now, no volume's row, a phone's level its own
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
  readonly playRef: RefObject<HTMLDivElement | null>;
  /** The stretches the player stepped over in this viewing, told by a sign in the bar. */
  readonly skipped: readonly SkippedStretch[];
}): JSX.Element {
  const { film, offer, moves, playRef, skipped } = props;
  const { videoRef } = film;
  const barRef = useRef<HTMLDivElement>(null);
  const source = useVideoTarget(videoRef);
  const isTv = isOnTelevision();
  // The overlay's set holds the menus and full screen the pad's row draws; the pad, its own (R43).
  const shown = useControlSet({ source, isTv, moves, form: "overlay" });
  const padShown = useControlSet({ source, isTv, moves, form: "pad" });
  usePlayersControls(barRef, videoRef);
  useDownFromTheFilm(videoRef, playRef);
  usePageAtItsFoot(barRef);
  const endsPlace = useEndsPlace();
  // With no top bar to hold it (D722 §12), Watch Together's sign stands with the menus, Cast's after
  // it (PadMenus), as they do over the film.
  const hasTopBar = use(PageHasTopBarContext);
  return (
    <div ref={barRef} className="page-controls" data-focus-container="" data-player-controls="">
      <PadTimeline source={source} isDisabled={!source.isReady} hasArrowsAsCommands />
      <RemotePad
        source={source}
        moves={moves}
        shown={padShown}
        sound={undefined}
        isDisabled={!source.isReady}
        isSoundDisabled={false}
        playRef={playRef}
      />
      <PadMenus
        menus={
          <>
            <TargetMenus target={source} shown={shown} onOpenChange={noMenuHeld} />
            {hasTopBar ? null : <TogetherSignOverTheFilm onOpenChange={noMenuHeld} />}
          </>
        }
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
