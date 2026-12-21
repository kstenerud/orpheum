// SPDX-License-Identifier: MPL-2.0

import type { PlayerControl, SequenceMoves } from "./player-control.ts";
import "./player-overlay.css";
import "./play-words.ts";

import {
  useRef,
  useState,
  type ComponentProps,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import { barControlsOf } from "./control-set.ts";
import { useControlSet } from "./control-set-here.ts";
import { ConvenienceArea, type OfferPiece } from "./convenience-area.tsx";
import { levelRowAttribute } from "./focus-engine.ts";
import { holdsArrowsAttribute } from "./focus-own-arrows.ts";
import { OverlayBack } from "./play-up.tsx";
import type { PlaybackTarget, PlayerSource } from "./playback-target.ts";
import { PlayerControls } from "./player-controls.tsx";
import { shownWith, type OverlayState } from "./player-overlay-state.ts";
import { OverlayShield } from "./overlay-shield.tsx";
import { OverThePicture } from "./over-the-picture.tsx";
import { useOverlay } from "./overlay-answers.ts";
import { useOverlayMeasured } from "./overlay-measure.ts";
import type { OverlayRefs } from "./overlay-presses.ts";
import { StopCastingHere } from "./stop-casting-here.tsx";
import { TargetMenus } from "./target-menus.tsx";
import { TargetTimeline } from "./target-timeline.tsx";
import { TalkingFace } from "./talking-face-shown.tsx";
import { isOnTelevision, useIsTouchPointer } from "./input-mode.ts";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { useIsFullScreen } from "./full-screen.ts";
import { useSessionPanelOpen } from "./session-panel-open.ts";
import { SideTapsContext } from "./side-taps.ts";
import type { FilmParts } from "./film-parts.ts";

/**
 * The player's full-screen overlay (D407 §1–§7; plans/player-overlay.md): over the film inside its
 * stage, so it stays in full screen, three rows a remote walks by Up and Down, each arrow to the
 * nearest control in its line, a straight run keeping its place across (D775): the way up and the
 * convenience area, where an offer (Up next, Still watching) shows, alone while the rest is hidden;
 * the scrub bar with where the film stands and its length; the buttons, ⏮ ⏪ ▶ ⏩ ⏭ at the start and
 * Talk 🔊 💬 ⚙ ⤢ at the end (player-menus.tsx). + and − move the volume from anywhere and show it a moment. Hidden, Left and Right seek and show the scrub bar alone, OK
 * and Up and Down show it all with focus on the scrub bar (player-overlay-state.ts, D410); a pause
 * opens and hides nothing, the picture marking it a moment (D701 §2), and all of it hides when idle
 * while the film plays, staying while it is paused (R54, D753 §1); a mouse's move, a click or a tap shows it all, leaving focus where it is,
 * as a desktop player's controls show, so a cast's receiver on a computer keeps its controls (D338
 * §5). The browser's own controls are in a shadow no remote reaches (the owner, Fire TV,
 * 2026-10-25). Drawn in full screen alone (page-controls.tsx), which a television's player opens
 * with; outside it the controls are under the film (D407 §9).
 */
export function PlayerOverlay(
  props: FilmParts & {
    /** The offer its convenience area draws, Up next or Still watching (convenience-area.tsx). */
    readonly offer?: OfferPiece | undefined;
    /** What its previous and next play, each shown only where given (D407 §2). */
    readonly moves?: SequenceMoves | undefined;
    /** A line under the way up, shown and hidden with it (OverlayRows' note). */
    readonly note?: ReactNode;
  },
): JSX.Element {
  const { offer, moves, note, ...film } = props;
  return (
    <OverlayOver
      videoRef={film.videoRef}
      pictureRef={film.videoRef}
      rows={(over) => (
        <OverlayRows
          source={over.source}
          isTv={over.isTv}
          refs={over.refs}
          convenience={{ film, offer, ...over.convenience }}
          moves={moves}
          note={note}
          onMenuOpenChange={over.onMenuOpenChange}
        />
      )}
    />
  );
}

/** What an overlay gives the rows it draws (OverlayOver): its target, its parts, its offer's state. */
interface OverlayGiven {
  readonly source: PlaybackTarget;
  readonly isTv: boolean;
  readonly refs: Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">;
  readonly convenience: Omit<ComponentProps<typeof ConvenienceArea>, "film" | "offer">;
  readonly onMenuOpenChange: (isOpen: boolean) => void;
}

/**
 * The overlay over a stage, whatever it shows (D555 §8: the Play page is one page whatever the
 * target): its showing, hiding and presses, over the rows it is given (rows). Over the video here
 * (PlayerOverlay) videoRef holds it, its picture (pictureRef) the video too; over another target
 * (target, a castee's), videoRef holds none, its presses go to the target, and focus leaving what
 * hides goes to its picture.
 */
function OverlayOver(props: {
  /** The video it lies over, whose events and keys it hears; holding none over another target. */
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** What focus goes to as the overlay hides: the video, or another target's picture. */
  readonly pictureRef: RefObject<HTMLElement | null>;
  /** The target it commands in place of the video's; undefined over the video. */
  readonly target?: PlaybackTarget | undefined;
  readonly rows: (over: OverlayGiven) => ReactNode;
}): JSX.Element {
  const overlayRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<HTMLInputElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const convenienceRef = useRef<HTMLDivElement>(null);
  const [hasOffer, setHasOffer] = useState(false);
  // Whether one of its menus is open, which holds it shown and takes its presses (D407 §6, §8).
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const refs = {
    overlayRef,
    playRef,
    scrubRef,
    buttonsRef,
    videoRef: props.videoRef,
    pictureRef: props.pictureRef,
    convenienceRef,
  };
  // The session sheet, opened by either chip through the tab's panel, holds it too.
  const isPanelOpen = useSessionPanelOpen();
  const overlay = useOverlay(refs, {
    hasOffer,
    isMenuOpen: isMenuOpen || isPanelOpen,
    target: props.target,
  });
  const { state, source, isTv } = overlay;
  const { isPhone } = useOverlayMeasured(overlayRef, state.shown);
  const isTouch = useIsTouchPointer();
  const convenience = {
    hasOffer,
    isOverlayFull: state.shown === "full",
    onOffered: setHasOffer,
    areaRef: convenienceRef,
  };
  return (
    <>
      <OverThePicture source={source} {...overlay.signs} />
      <TalkingFace />
      <div
        ref={overlayRef}
        className="player-overlay"
        data-shown={shownWith(state.shown, hasOffer)}
        data-offer={hasOffer ? "" : undefined}
        data-layout={isPhone ? "phone" : undefined}
        data-focus-container=""
        {...{ [holdsArrowsAttribute]: "" }}
        data-player-controls=""
      >
        <SideTapsContext value={isPhone && isTouch ? overlay.sideTaps : undefined}>
          {props.rows({ source, isTv, refs, convenience, onMenuOpenChange: setIsMenuOpen })}
        </SideTapsContext>
        <OverlayShield isShown={isRowsShown(state.shown)} />
      </div>
    </>
  );
}

/**
 * Whether the overlay's rows show, which its shield's hold starts from (OverlayShield): all of it, or
 * the scrub bar alone; not the offer alone, whose own tap shows the rest.
 */
function isRowsShown(shown: OverlayState["shown"]): boolean {
  return shown === "full" || shown === "scrub";
}

/**
 * The overlay's three rows (D407 §1): the way up and the convenience area (convenience-area.tsx);
 * the scrub bar; the buttons, those the device shows (controlSet), the menus (player-menus.tsx)
 * and, in full screen alone, which hides the bar that carries it in the window, the bar's pill,
 * where the film plays and whether anyone else watches (NowPlayingPill, D766 §B9, D772 §4), before
 * full screen, in place of the Cast and Watch Together signs (D753); on a television the pill sits in
 * the top row after ←, which a d-pad reaches (D752 §14); and previous and next where
 * the sequence has them (moves); under the way up, a line the player is given (note), which comes and
 * goes with the top row: a Watch Together guest's word that the host controls the film (D774 §7). No row wraps (player-overlay.css). Exported for the UI gallery, which draws the real rows over no film (ui-gallery.tsx);
 * what the overlay does with them, its showing, hiding and presses, is PlayerOverlay's.
 */
export function OverlayRows({
  source,
  isTv,
  refs,
  convenience,
  moves,
  note,
  onMenuOpenChange,
}: {
  readonly source: PlaybackTarget;
  readonly isTv: boolean;
  readonly refs: Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">;
  readonly convenience: ComponentProps<typeof ConvenienceArea>;
  readonly moves: SequenceMoves | undefined;
  /** A line under the way up, drawn in the heading so it hides with it (player-overlay.css). */
  readonly note?: ReactNode;
  readonly onMenuOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const shown = useControlSet({ source, isTv, moves, form: "overlay" });
  // In the window the bar carries the pill (D766 §B9); full screen hides the bar, so the overlay does.
  const isFullScreen = useIsFullScreen();
  const pill = <NowPlayingPill isCompact />;
  return (
    <OverlayRowsOf
      top={
        <>
          <StopCastingHere isSenderNamed />
          <div className="player-overlay__heading">
            <OverlayBack />
            {isTv ? pill : null}
            {note}
          </div>
          <ConvenienceArea {...convenience} />
        </>
      }
      source={source}
      refs={refs}
      controls={barControlsOf(shown)}
      moves={moves}
      menus={<TargetMenus target={source} shown={shown} onOpenChange={onMenuOpenChange} />}
      places={!isTv && isFullScreen ? pill : null}
      isOverTheFilm
    />
  );
}

/** The rows' parts held by no ref, as on the cast's remote, which has no overlay to work them. */
const noRefs: Partial<Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">> = {};

/**
 * The overlay's three rows as laid out (D407 §1), whatever fills them: the top row's pieces (top);
 * the scrub bar over source; the buttons, the bar's controls (controls) with previous and next where
 * moves has them, and the menus' openers. The overlay's (OverlayRows), and the cast's remote's, which
 * takes the overlay's set and layout for its film on the receiver (D444): over the film
 * (isOverTheFilm) the scrub bar's arrows are the overlay's commands, on the remote's page the
 * slider's own.
 */
function OverlayRowsOf(props: {
  readonly top: ReactNode;
  readonly source: PlayerSource;
  readonly refs?: Partial<Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">>;
  readonly controls: readonly PlayerControl[];
  readonly moves: SequenceMoves | undefined;
  readonly menus: ReactNode;
  /** Where and with whom it plays, after the menus and a line (PlayerControls' places). */
  readonly places: ReactNode;
  readonly isOverTheFilm: boolean;
}): JSX.Element {
  const { source } = props;
  const { playRef, scrubRef, buttonsRef, videoRef } = props.refs ?? noRefs;
  return (
    <>
      <div className="player-overlay__row player-overlay__top" data-focus-container="">
        {props.top}
      </div>
      <div className="player-overlay__row player-overlay__scrub" data-focus-container="">
        <TargetTimeline
          target={source}
          inputRef={scrubRef}
          hasArrowsAsCommands={props.isOverTheFilm}
          timesClassName="player-overlay__times"
        />
      </div>
      <div
        ref={buttonsRef}
        className="player-overlay__row player-overlay__buttons"
        data-focus-container=""
        {...{ [levelRowAttribute]: "" }}
      >
        <PlayerControls
          source={source}
          controls={props.controls}
          isOverVideo
          isOverlayRow
          // Larger off a television (D555 §8); a television's keeps its size.
          isPlayLarger={!isOnTelevision()}
          playRef={playRef}
          moves={props.moves}
          menus={props.menus}
          places={props.places}
          videoRef={videoRef}
        />
      </div>
    </>
  );
}
