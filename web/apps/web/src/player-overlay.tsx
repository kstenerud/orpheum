// SPDX-License-Identifier: MPL-2.0

import type { PlayerControl, SequenceMoves } from "./player-control.ts";
import "./player-overlay.css";
import "./play-words.ts";

import {
  use,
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
import { useBackTarget } from "./input-told.ts";
import { OverlayBack } from "./play-up.tsx";
import { PlayUpwardContext } from "./play-upward.ts";
import type { Route } from "./router.ts";
import { parentOf } from "./upward.ts";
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
          isBackAbove={over.isBackAbove}
        />
      )}
    />
  );
}

/** Another target's stage holds no video: its presses go to the target (OverlayOver). */
const noVideo: RefObject<HTMLVideoElement | null> = { current: null };

/** Another target's film, as an offer over it reads it: no video here, no link measured. */
const notHere: FilmParts = { videoRef: noVideo, readLinkKbps: () => undefined, failure: undefined };

/**
 * The player's overlay over another target, a castee (D555 §8, P20): the video's own rows and
 * layout over its picture (pictureRef), commanding target, all of it shown throughout
 * (useOverlay), the target's offer (offer) in its convenience area (P21), and its menus as
 * menusAround holds them: a cast's start takes no press on them (D569 §2).
 */
export function TargetOverlay(props: {
  readonly target: PlaybackTarget;
  readonly pictureRef: RefObject<HTMLElement | null>;
  readonly offer: OfferPiece;
  readonly moves: SequenceMoves | undefined;
  readonly menusAround: (menus: JSX.Element) => ReactNode;
  /** Its ▶, which a cast's start focuses as the TV is ready paused (D569 §3). */
  readonly playRef: RefObject<HTMLDivElement | null>;
  /** What stands in full screen's place (OverlayRows'): the castee page's end of the cast (D803). */
  readonly inFullScreensPlace?: OverlayRowsProps["inFullScreensPlace"];
}): JSX.Element {
  const { offer, moves, menusAround } = props;
  return (
    <OverlayOver
      videoRef={noVideo}
      pictureRef={props.pictureRef}
      playRef={props.playRef}
      target={props.target}
      rows={(over) => (
        <OverlayRows
          source={over.source}
          isTv={over.isTv}
          refs={over.refs}
          convenience={{ film: notHere, offer, ...over.convenience }}
          moves={moves}
          onMenuOpenChange={over.onMenuOpenChange}
          isBackAbove={over.isBackAbove}
          menusAround={menusAround}
          inFullScreensPlace={props.inFullScreensPlace}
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
  /** Whether the way back stands above the timeline, not in the buttons' row (P7, P8). */
  readonly isBackAbove: boolean;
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
  /** Its ▶, where what it lies over focuses it; its own otherwise. */
  readonly playRef?: RefObject<HTMLDivElement | null> | undefined;
  readonly rows: (over: OverlayGiven) => ReactNode;
}): JSX.Element {
  const refs = useOverlayRefs(props.videoRef, props.pictureRef, props.playRef);
  const { overlayRef, convenienceRef } = refs;
  const [hasOffer, setHasOffer] = useState(false);
  // Whether one of its menus is open, which holds it shown and takes its presses (D407 §6, §8).
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // The session sheet, opened by either chip through the tab's panel, holds it too.
  const isPanelOpen = useSessionPanelOpen();
  const overlay = useOverlay(refs, {
    hasOffer,
    isMenuOpen: isMenuOpen || isPanelOpen,
    target: props.target,
  });
  const { state, source, isTv } = overlay;
  const { isPhone, isBackAbove } = useOverlayMeasured(overlayRef, state.shown);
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
          {props.rows({
            source,
            isTv,
            refs,
            convenience,
            onMenuOpenChange: setIsMenuOpen,
            isBackAbove,
          })}
        </SideTapsContext>
        <OverlayShield isShown={isRowsShown(state.shown)} />
      </div>
    </>
  );
}

/** The overlay's own refs, with the video, the picture it lies over and its ▶ if given (OverlayOver). */
function useOverlayRefs(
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

/**
 * Whether the overlay's rows show, which its shield's hold starts from (OverlayShield): all of it, or
 * the scrub bar alone; not the offer alone, whose own tap shows the rest.
 */
function isRowsShown(shown: OverlayState["shown"]): boolean {
  return shown === "full" || shown === "scrub";
}

/**
 * Where Back goes up to while the overlay draws no ← of its own, in a window off a television, with
 * nothing of the app behind the page: the page of what plays, as the ← went (D367 §6, P4).
 */
function UpByBack(): JSX.Element | null {
  const upward = use(PlayUpwardContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  return parent === undefined ? null : <UpTo up={parent.to} />;
}

function UpTo(props: { readonly up: Route }): null {
  useBackTarget(props.up);
  return null;
}

/** OverlayRows' props, each said there. */
interface OverlayRowsProps {
  readonly source: PlaybackTarget;
  readonly isTv: boolean;
  readonly refs: Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">;
  readonly convenience: ComponentProps<typeof ConvenienceArea>;
  readonly moves: SequenceMoves | undefined;
  /** A line under the way up, drawn in the heading so it hides with it (player-overlay.css). */
  readonly note?: ReactNode;
  readonly onMenuOpenChange: (isOpen: boolean) => void;
  /** Whether full screen's way back stands above the timeline, not in the buttons' row (P7, P8). */
  readonly isBackAbove?: boolean | undefined;
  /** What holds the menus, over a castee its start's wait (TargetOverlay); the menus alone if none. */
  readonly menusAround?: ((menus: JSX.Element) => ReactNode) | undefined;
  /**
   * What stands in full screen's place where the row has none, told as a question it asks opens and
   * closes, so the overlay stays shown while it is asked: the castee page's end of the cast (D803).
   */
  readonly inFullScreensPlace?:
    ((onAskingChange: (isAsking: boolean) => void) => ReactNode) | undefined;
}

/**
 * The overlay's three rows (D407 §1): the top row, the convenience area (convenience-area.tsx) and
 * a guest's note; the way back is the bar's in the window, and in full screen, which a television's
 * player always is (D792), at the overlay's bottom, in the buttons' row or above the timeline (P4,
 * P6–P8);
 * the scrub bar; the buttons, those the device shows (controlSet), the menus (player-menus.tsx)
 * and, in full screen alone, which hides the bar that carries it in the window, the bar's pill,
 * where the film plays and whether anyone else watches (NowPlayingPill, D766 §B9, D772 §4), before
 * full screen, in place of the Cast and Watch Together signs (D753), on a television too, where the
 * d-pad reaches it in the row (D792, amending D752 §14); and previous and next where
 * the sequence has them (moves); in the top row, a line the player is given (note), which comes and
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
  isBackAbove,
  menusAround,
  inFullScreensPlace,
}: OverlayRowsProps): JSX.Element {
  const shown = useControlSet({ source, isTv, moves, form: "overlay" });
  // In the window the bar carries the pill and the way back (D766 §B9, P1, P4); full screen hides the
  // bar, so the overlay does, the way back at its bottom (P6–P8). A television's player fills its
  // screen, and is drawn as full screen is (D792).
  const isFullScreen = useIsFullScreen() || isTv;
  const pill = <NowPlayingPill isCompact />;
  // The one way back (player-back.tsx), its film named (P9), marked by overlayUpClass, by which Up
  // next puts itself away (step 6).
  // A guest's question to leave holds the overlay shown as a menu does: its hiding would hide the
  // open question, modal still, and every touch with it (the owner, 2026-12-22).
  const back = isFullScreen ? (
    <OverlayBack isFilmNamed onQuestionOpenChange={onMenuOpenChange} />
  ) : undefined;
  return (
    <OverlayRowsOf
      top={
        <>
          {/* Its question holds the overlay shown, as a guest's question to leave does (D822). */}
          <StopCastingHere isSenderNamed onAskingChange={onMenuOpenChange} />
          <div className="player-overlay__heading">
            {isFullScreen ? null : <UpByBack />}
            {note}
          </div>
          <ConvenienceArea {...convenience} />
        </>
      }
      source={source}
      refs={refs}
      controls={barControlsOf(shown)}
      moves={moves}
      menus={(menusAround ?? alone)(
        <TargetMenus target={source} shown={shown} onOpenChange={onMenuOpenChange} />,
      )}
      places={isFullScreen ? pill : null}
      back={back}
      isBackAbove={isBackAbove === true}
      isOverTheFilm
      inFullScreensPlace={inFullScreensPlace?.(onMenuOpenChange)}
    />
  );
}

/** The menus held by nothing (OverlayRows' menusAround). */
function alone(menus: JSX.Element): ReactNode {
  return menus;
}

/** The rows' parts held by no ref, as on the cast's remote, which has no overlay to work them. */
const noRefs: Partial<Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">> = {};

/** OverlayRowsOf's props, each said there. */
interface RowsOfProps {
  readonly top: ReactNode;
  readonly source: PlayerSource;
  readonly refs?: Partial<Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">>;
  readonly controls: readonly PlayerControl[];
  readonly moves: SequenceMoves | undefined;
  readonly menus: ReactNode;
  /** Where and with whom it plays, after the menus and a line (PlayerControls' places). */
  readonly places: ReactNode;
  /**
   * The way back, full screen's alone: at the buttons' row's left, the transport centred (P6), or
   * where the row is short of room (isBackAbove) above the timeline, level with the times (P7, P8).
   */
  readonly back?: JSX.Element | undefined;
  readonly isBackAbove?: boolean | undefined;
  readonly isOverTheFilm: boolean;
  /** What stands in full screen's place where the row has none (PlayerControls'). */
  readonly inFullScreensPlace?: ReactNode;
}

/**
 * The overlay's three rows as laid out (D407 §1), whatever fills them: the top row's pieces (top);
 * the scrub bar over source; the buttons, the bar's controls (controls) with previous and next where
 * moves has them, and the menus' openers. The overlay's (OverlayRows), and the cast's remote's, which
 * takes the overlay's set and layout for its film on the receiver (D444): over the film
 * (isOverTheFilm) the scrub bar's arrows are the overlay's commands, on the remote's page the
 * slider's own.
 */
function OverlayRowsOf(props: RowsOfProps): JSX.Element {
  const { source, back } = props;
  const { playRef, scrubRef, buttonsRef, videoRef } = props.refs ?? noRefs;
  const backAbove = back !== undefined && props.isBackAbove === true ? back : undefined;
  const backInRow = back !== undefined && props.isBackAbove !== true ? back : undefined;
  return (
    <>
      <div className="player-overlay__row player-overlay__top" data-focus-container="">
        {props.top}
      </div>
      <div
        className={
          backAbove === undefined
            ? "player-overlay__row player-overlay__scrub"
            : "player-overlay__row player-overlay__scrub player-overlay__scrub--back"
        }
        data-focus-container=""
      >
        {backAbove === undefined ? null : <div className="player-overlay__back">{backAbove}</div>}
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
          start={backInRow}
          videoRef={videoRef}
          inFullScreensPlace={props.inFullScreensPlace}
        />
      </div>
    </>
  );
}
