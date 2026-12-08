// SPDX-License-Identifier: MPL-2.0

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

import { CastSignOverTheFilmContext } from "./cast-sign-over-the-film.tsx";
import { ConvenienceArea, EndsAt, leftMsOf, type OfferPiece } from "./convenience-area.tsx";
import { useIsVolumeSettable } from "./film-volume.ts";
import { holdsArrowsAttribute, levelRowAttribute } from "./focus-engine.ts";
import { isThisHandheld } from "./handheld.ts";
import { useHeldDown } from "./held-down.ts";
import { useLatest } from "./latest.ts";
import { GuestsMenusContext } from "./guest-page.ts";
import { OverlayUp, PlayUpwardContext } from "./play-up.tsx";
import { usePlayersControls } from "./player-commands.ts";
import type { PlaybackTarget, PlayerSource } from "./playback-target.ts";
import { PlayerControls, type PlayerControl, type SequenceMoves } from "./player-controls.tsx";
import { CommandRightsContext, useVideoTarget } from "./video-target.ts";
import {
  afterPictureTap,
  controlsShown,
  shownWith,
  type OverlayControl,
  type OverlayState,
} from "./player-overlay-state.ts";
import { useAnswersPictureTaps, useOpensAtThePointer } from "./player-taps.ts";
import { OverlayShield } from "./overlay-shield.tsx";
import { OverThePicture, type PictureSigns } from "./over-the-picture.tsx";
import { useCaptionsAboveTheRows, useOverlayMeasured } from "./overlay-measure.ts";
import { useOverlayHiding } from "./overlay-hiding.ts";
import { useOverlayPresses, type OverlayRefs } from "./overlay-presses.ts";
import { useStageNow } from "./overlay-stage.ts";
import { StopCastingHere } from "./stop-casting-here.tsx";
import { TargetMenus } from "./target-menus.tsx";
import { TargetTimeline } from "./target-timeline.tsx";
import { TogetherSignOverTheFilm } from "./together-over-the-film.tsx";
import { peopleOf, useSessionVoice } from "./together-voice.tsx";
import { isOnTelevision, isTouchPointer } from "./input-mode.ts";
import { useIsFullScreen } from "./full-screen.ts";
import { useVolumeShown } from "./volume-shown.ts";
import { SideTapsContext, type SideTaps } from "./side-taps.ts";
import { useStartRefused } from "./start-refused.ts";
import type { FilmParts } from "./film-parts.ts";

/**
 * The player's full-screen overlay (D407 §1–§7; plans/player-overlay.md): over the film inside its
 * stage, so it stays in full screen, three rows a remote walks by Up and Down, each a focus
 * container that remembers its last focused control (focus-memory.ts): the way up and the
 * convenience area, where an offer (Up next, Still watching) shows, alone while the rest is hidden;
 * the scrub bar with where the film stands and its length; the buttons, ⏮ ⏪ ▶ ⏩ ⏭ at the start and
 * 🔈 💬 🎧 ⁝ ⤢ at the end. + and − move the volume from anywhere and show it a moment. Hidden, Left and Right seek and show the scrub bar alone, OK
 * plays, or pauses and shows the pause sign, and Up and Down show it all with focus on the scrub
 * bar (player-overlay-state.ts, D410); a mouse's move, a click or a tap shows it all, leaving focus where it is,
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
  },
): JSX.Element {
  const { offer, moves, ...film } = props;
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
  readonly convenience: Omit<ComponentProps<typeof ConvenienceArea>, "ends" | "film" | "offer">;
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
  const playRef = useRef<HTMLButtonElement>(null);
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
  const overlay = useOverlay(refs, { hasOffer, isMenuOpen, target: props.target });
  const { state, source, isTv } = overlay;
  const { isPhone, coveredShare } = useOverlayMeasured(overlayRef, state.shown);
  useCaptionsAboveTheRows(state.shown === "full" ? coveredShare : 0);
  const convenience = {
    hasOffer,
    isOverlayFull: state.shown === "full",
    onOffered: setHasOffer,
    areaRef: convenienceRef,
  };
  return (
    <>
      <OverThePicture state={state} source={source} {...overlay.signs} />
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
        <SideTapsContext value={isPhone && isTouchPointer() ? overlay.sideTaps : undefined}>
          {props.rows({ source, isTv, refs, convenience, onMenuOpenChange: setIsMenuOpen })}
        </SideTapsContext>
        <OverlayShield isShown={isRowsShown(state.shown)} />
      </div>
    </>
  );
}

/**
 * Whether the overlay's rows show, which its shield's hold starts from (OverlayShield): all of it, the scrub
 * bar alone, or under the pause sign; not the offer alone, whose own tap shows the rest.
 */
function isRowsShown(shown: OverlayState["shown"]): boolean {
  return shown === "full" || shown === "scrub" || shown === "paused";
}

/**
 * What the overlay shows and how it answers: its state, what a mouse, a press and time do to it,
 * and the film it reads; it is the player's own controls for that film (usePlayersControls).
 */
function useOverlay(
  refs: OverlayRefs,
  told: {
    readonly hasOffer: boolean;
    readonly isMenuOpen: boolean;
    readonly target: PlaybackTarget | undefined;
  },
): {
  readonly state: OverlayState;
  readonly source: PlaybackTarget;
  readonly isTv: boolean;
  readonly signs: PictureSigns;
  readonly sideTaps: SideTaps;
} {
  const { hasOffer, isMenuOpen, target } = told;
  const isTv = isOnTelevision();
  const [state, setState] = useState<OverlayState>(() => openedWith(isTv));
  const isCovered = state.shown === "hidden" || state.shown === "convenience";
  const videoTarget = useVideoTarget(refs.videoRef, isCovered);
  const source = target ?? videoTarget;
  // A Watch Together guest's presses do what its drawn controls do, and no more (D557 §6).
  const stageNow = useStageNow(refs, target, use(CommandRightsContext));
  const notePress = useOverlayHiding({
    state,
    setState,
    isPaused: source.isPaused,
    isMenuOpen,
    isScrubHeld: useHeldDown(refs.scrubRef),
    ...refs,
  });
  const stateRef = useLatest(state);
  const isMenuOpenRef = useLatest(isMenuOpen);
  const { onPictureTap, feedback, seekBySide } = useAnswersPictureTaps(refs.videoRef, () => {
    setState(afterPictureTap(stateRef.current));
    notePress();
  });
  useOpensAtThePointer(
    () => {
      setState({ shown: "full", shownBy: "pointer" });
      notePress();
    },
    { isHeld: () => isMenuOpenRef.current, onPictureTap },
  );
  const volume = useVolumeShown();
  const presses = { state, setState, isTv, hasOffer, isMenuOpen, onVolumeShown: volume.show };
  useOverlayPresses({ ...presses, notePress, stageNow, ...refs });
  usePlayersControls(refs.overlayRef, refs.pictureRef);
  const isStartRefused = useStartRefused(refs, () => {
    setState({ shown: "full", shownBy: isTv ? "remote" : "pointer" });
  });
  const signs = { isVolumeShown: volume.isShown, seekFeedback: feedback, isStartRefused };
  return { state, source, isTv, signs, sideTaps: { seekBySide } };
}

/**
 * The overlay as the player opens: hidden on every device, the picture alone with nothing ringed
 * (ui-audit-2026-11-04.md §3, the player: "no ring, controls hidden"); the first press shows it
 * (player-overlay-state.ts), a remote's on a television.
 */
function openedWith(isTv: boolean): OverlayState {
  return { shown: "hidden", shownBy: isTv ? "remote" : "pointer" };
}

/**
 * The tray's signs over the film, after the menus at the buttons row's end, before full screen:
 * Watch Together's, then Cast's (D538 §7, amending D422 §1 and D423 §1), so the top row's title keeps
 * its width and a remote finds every control in one row. Only while the film shows full screen,
 * which hides the page's top bar and its own signs: with the bar in sight, the row drew them twice
 * (the owner, 2026-11-23: "Let's hide them from the bottom button row in any playback page whenever
 * the top bar is visible").
 */
function SignsOverTheFilm(props: {
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const castSign = use(CastSignOverTheFilmContext);
  if (!useIsFullScreen()) {
    return null;
  }
  return (
    <>
      <TogetherSignOverTheFilm onOpenChange={props.onOpenChange} />
      {castSign(props.onOpenChange)}
    </>
  );
}

/**
 * The overlay's three rows (D407 §1): the way up and the convenience area (convenience-area.tsx);
 * the scrub bar; the buttons, those the device shows (controlsShown), the menus (player-menus.tsx)
 * and the signs over the film (SignsOverTheFilm) before full screen, and previous and next where
 * the sequence has them (moves). No row wraps (player-overlay.css). Exported for the UI gallery, which draws the real rows over no film (ui-gallery.tsx);
 * what the overlay does with them, its showing, hiding and presses, is PlayerOverlay's.
 */
export function OverlayRows({
  source,
  isTv,
  refs,
  convenience,
  moves,
  onMenuOpenChange,
}: {
  readonly source: PlaybackTarget;
  readonly isTv: boolean;
  readonly refs: Pick<OverlayRefs, "playRef" | "scrubRef" | "buttonsRef" | "videoRef">;
  readonly convenience: Omit<ComponentProps<typeof ConvenienceArea>, "ends">;
  readonly moves: SequenceMoves | undefined;
  readonly onMenuOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const shown = useControlsShown(isTv, moves);
  return (
    <OverlayRowsOf
      top={
        <>
          <StopCastingHere />
          <div className="player-overlay__heading">
            <OverlayUp />
            <EndsAt leftMs={leftMsOf(source)} isShown={convenience.isOverlayFull} />
          </div>
          <ConvenienceArea {...convenience} ends={undefined} />
        </>
      }
      source={source}
      refs={refs}
      controls={barControlsOf(shown)}
      moves={moves}
      menus={
        <>
          <TargetMenus target={source} shown={shown} onOpenChange={onMenuOpenChange} />
          <SignsOverTheFilm onOpenChange={onMenuOpenChange} />
        </>
      }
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
          videoRef={videoRef}
        />
      </div>
    </>
  );
}

/** The controls the overlay shows on this device (controlsShown), and the bar under the film. */
export function useControlsShown(
  isTv: boolean,
  moves: SequenceMoves | undefined,
): readonly OverlayControl[] {
  const upward = use(PlayUpwardContext);
  const isVolumeSettable = useIsVolumeSettable();
  const voice = useSessionVoice();
  const rights = use(CommandRightsContext);
  // A Watch Together guest's own page has no Up but draws the menus that hold its tracks.
  const isGuestsMenus = use(GuestsMenusContext);
  return controlsShown({
    ...rights,
    isTelevision: isTv,
    isTouch: isThisHandheld(),
    isVolumeSettable,
    hasVoicesToMix: voice !== undefined && peopleOf(voice.snapshot).length > 0,
    hasPrevious: moves?.previous !== undefined,
    hasNext: moves?.next !== undefined,
    isReceiver: upward === undefined && isGuestsMenus !== true,
  });
}

/**
 * The bar's controls among those the overlay shows, which the bar draws today: the sound is 🔈 among
 * the menus (player-menus.tsx), not the bar's mute and slider.
 */
function barControlsOf(shown: readonly OverlayControl[]): PlayerControl[] {
  const drawn: Partial<Record<OverlayControl, PlayerControl>> = {
    previous: "previous",
    seekBack: "steps",
    play: "play",
    next: "next",
    fullScreen: "fullScreen",
  };
  return [...new Set(shown.flatMap((control) => drawn[control] ?? []))];
}
