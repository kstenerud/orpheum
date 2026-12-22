// SPDX-License-Identifier: MPL-2.0

import type { SequenceMoves } from "./player-control.ts";
import "./page-controls.css";
import "./play-words.ts";

import type { SkippedStretch } from "@orpheum/player";
import { useRef, useState, type JSX, type ReactNode, type RefObject } from "react";

import { ChromecastConnectingOverTheFilm } from "./chromecast-connecting.tsx";
import {
  useDownFromTheFilm,
  useFullscreenStage,
  usePageAtItsFoot,
  usePlayFocusedAsFullScreenEnds,
  usePressesOnTheFilm,
} from "./controls-of-the-film.ts";
import { ConvenienceArea, type OfferPiece } from "./convenience-area.tsx";
import { OverlayBack } from "./play-up.tsx";
import { usePlayersControls } from "./player-commands.ts";
import { TargetMenus } from "./target-menus.tsx";
import { useVideoTarget } from "./video-target.ts";
import { PlayerOverlay } from "./player-overlay.tsx";
import { useControlSet } from "./control-set-here.ts";
import { SkippedPopUp, SkippedSign } from "./skipped-parts.tsx";
import { PhonePlayer } from "./phone-player.tsx";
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
 * undoing each other), a finger's never (usePressesOnTheFilm); note is a line the overlay draws
 * under its way up (PlayerOverlay). Held upright, the offers alone are over the picture, at its
 * bottom-right (OffersOverThePicture, P21). Over the film too, in and out of
 * full screen, the Pill that tells a long stretch skipped, or the dialog that the film cannot go on
 * (SkippedPopUp), and a Google Cast device being connected, with Cancel (D570 §2). The switch is made in the Play page's pieces, not in the film player's stage,
 * which Watch Together's guest shares (the plan's §6 audit).
 */
export function OverTheFilm(
  props: FilmParts &
    ControlsGiven & {
      readonly shouldOpenFullScreen?: boolean | undefined;
      readonly hasPressesOnTheFilm?: boolean | undefined;
      /** A line the overlay draws under its way up, coming and going with it (PlayerOverlay). */
      readonly note?: ReactNode;
    },
): JSX.Element | null {
  const { shouldOpenFullScreen, hasPressesOnTheFilm, offer, moves, note, ...film } = props;
  const isOver = useHasControlsOverThePicture();
  useFullscreenStage(film.videoRef, shouldOpenFullScreen === true);
  usePressesOnTheFilm(film.videoRef, hasPressesOnTheFilm === true);
  return (
    <>
      {isOver ? (
        <PlayerOverlay {...film} offer={offer} moves={moves} note={note} />
      ) : (
        <OffersOverThePicture film={film} offer={offer} />
      )}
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
 * The stretches the player skipped are heard here, drawn or not, so the bar's sign names each. The
 * offers are over the picture, not here (OverTheFilm, P21).
 */
export function PageControls(props: FilmParts & Pick<ControlsGiven, "moves">): JSX.Element | null {
  const { moves, ...film } = props;
  const isOver = useHasControlsOverThePicture();
  const playRef = useRef<HTMLDivElement>(null);
  usePlayFocusedAsFullScreenEnds(isOver, playRef);
  const skipped = useSkippedStretches(film.videoRef);
  return isOver ? null : (
    <ControlsBar film={film} moves={moves} playRef={playRef} skipped={skipped} />
  );
}

/** A menu of the bar's opening or closing holds nothing: the bar under the film never hides. */
const noMenuHeld = (): void => undefined;

/**
 * The controls under the film held upright or as narrow as a phone, the phone's player (PhonePlayer,
 * R42; the owner, 2026-11-26: "the layout in portrait for local playback" is the remote's 3×3 pad):
 * the timeline with the time under it; the pad, its buttons those
 * the device shows (useControlSet) and can press now, no volume's row, a phone's level its own
 * (D555 §10); the buttons' row, its menus those the device shows from under back 10 s and ⤢ under
 * forward 10 s (P13); at the panel's top the note of what was skipped and a television's ‹, its one
 * way up. No sign of Cast or Watch Together, and no time the film ends (R42, R44): the
 * chip row's menus are the film's own. Always shown. The video is a
 * stop for the arrows and Tab, where Left and Right seek and OK and Space play and pause
 * (player-commands.ts), and Down goes into the pad, to play.
 */
function ControlsBar(props: {
  readonly film: FilmParts;
  readonly moves: SequenceMoves | undefined;
  readonly playRef: RefObject<HTMLDivElement | null>;
  /** The stretches the player stepped over in this viewing, told by a sign in the bar. */
  readonly skipped: readonly SkippedStretch[];
}): JSX.Element {
  const { film, moves, playRef, skipped } = props;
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
  return (
    <PhonePlayer
      className="page-controls"
      rootRef={barRef}
      isFocusContainer
      target={source}
      isDisabled={!source.isReady}
      hasArrowsAsCommands
      pad={{ moves, shown: padShown, sound: undefined, isSoundDisabled: false, playRef }}
      chips={<TargetMenus target={source} shown={shown} onOpenChange={noMenuHeld} />}
      fullScreenOf={shown.includes("fullScreen") ? videoRef : undefined}
      top={
        <>
          <SkippedSign stretches={skipped} />
          {isTv ? <OverlayBack /> : null}
        </>
      }
    />
  );
}

/**
 * The offers over the picture of a device held upright out of full screen (P21, R56): Up next, Skip
 * and Still watching at the picture's bottom-right, 12 px in, their card's words without its still
 * (phone-player.css), where they move none of the controls under it (PageControls). A press on one
 * is the offer's alone: the film takes a mouse's clicks on its video only (usePressesOnTheFilm).
 */
function OffersOverThePicture(props: {
  readonly film: FilmParts;
  readonly offer: OfferPiece | undefined;
}): JSX.Element {
  const areaRef = useRef<HTMLDivElement>(null);
  const [hasOffer, setHasOffer] = useState(false);
  return (
    <div className="phone-player__offers">
      <ConvenienceArea
        film={props.film}
        offer={props.offer}
        hasOffer={hasOffer}
        isOverlayFull
        onOffered={setHasOffer}
        areaRef={areaRef}
      />
    </div>
  );
}
