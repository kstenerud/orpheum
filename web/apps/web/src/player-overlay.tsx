// SPDX-License-Identifier: MPL-2.0

import "./player-overlay.css";
import "./play-words.ts";

import {
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import { CastSignOverTheFilmContext } from "./cast-sign-over-the-film.tsx";
import { ConvenienceArea, EndsAt, leftMsOf, type OfferPiece } from "./convenience-area.tsx";
import { useIsVolumeSettable } from "./film-volume-slider.tsx";
import type { FilmParts } from "./film-player.tsx";
import { holdsArrowsAttribute, levelRowAttribute } from "./focus-engine.ts";
import { isThisHandheld } from "./handheld.ts";
import { useHeldDown } from "./held-down.ts";
import { useCommands } from "./input-layer.tsx";
import { useLatest } from "./latest.ts";
import { GuestsMenusContext } from "./guest-page.ts";
import { OverlayUp, PlayUpwardContext } from "./play-up.tsx";
import { usePlayersControls, type PlayerStage } from "./player-commands.ts";
import type { PlaybackTarget, PlayerSource } from "./playback-target.ts";
import {
  CommandRightsContext,
  PlayerControls,
  useVideoTarget,
  type PlayerControl,
  type SequenceMoves,
} from "./player-controls.tsx";
import {
  afterPictureTap,
  controlsShown,
  hideAfter,
  overlayAnswer,
  shownWith,
  type OverlayAnswer,
  type OverlayControl,
  type OverlayState,
  type PressContext,
} from "./player-overlay-state.ts";
import { useAnswersPictureTaps, useOpensAtThePointer } from "./player-taps.ts";
import { OverlayShield } from "./overlay-shield.tsx";
import { OverThePicture, useVolumeShown, type PictureSigns } from "./over-the-picture.tsx";
import { useCaptionsAboveTheRows, useOverlayMeasured } from "./overlay-measure.ts";
import { SideTapsContext, type SideTaps } from "./phone-side-taps.tsx";
import { useStartRefused } from "./start-refused-shown.tsx";
import { focusThePicture, useStageNow } from "./overlay-stage.ts";
import { StopCastingHere } from "./stop-casting-here.tsx";
import { useIsFullScreen } from "./full-screen-button.tsx";
import { TargetMenus } from "./target-menus.tsx";
import { TargetTimeline } from "./target-timeline.tsx";
import { noteSteppedElsewhere } from "./timeline.tsx";
import { TogetherSignOverTheFilm } from "./together-over-the-film.tsx";
import { peopleOf, useSessionVoice } from "./together-voice.tsx";
import { isOnTelevision, isTouchPointer } from "./input-mode.ts";
import { focusWithTheBrowsersRing } from "./focus-navigation.ts";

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
export interface OverlayGiven {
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
export function OverlayOver(props: {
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
 * What the overlay's parts hold: itself, play, the scrub bar, the buttons' row, the video (none over
 * another target), its picture and the convenience area.
 */
interface OverlayRefs {
  readonly overlayRef: RefObject<HTMLDivElement | null>;
  readonly playRef: RefObject<HTMLButtonElement | null>;
  readonly scrubRef: RefObject<HTMLInputElement | null>;
  readonly buttonsRef: RefObject<HTMLDivElement | null>;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** What focus goes to as the overlay hides: the video, or another target's picture. */
  readonly pictureRef: RefObject<HTMLElement | null>;
  readonly convenienceRef: RefObject<HTMLDivElement | null>;
}

/**
 * The tray's signs over the film, after the menus at the buttons row's end, before full screen:
 * Watch Together's, then Cast's (D538 §7, amending D422 §1 and D423 §1), so the top row's title keeps
 * its width and a remote finds every control in one row. Only while the film shows full screen,
 * which hides the page's top bar and its own signs: with the bar in sight, the row drew them twice
 * (the owner, 2026-11-23: "Let's hide them from the bottom button row in any playback page whenever
 * the top bar is visible").
 */
export function SignsOverTheFilm(props: {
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
export function OverlayRowsOf(props: {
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
export function barControlsOf(shown: readonly OverlayControl[]): PlayerControl[] {
  const drawn: Partial<Record<OverlayControl, PlayerControl>> = {
    previous: "previous",
    seekBack: "steps",
    play: "play",
    next: "next",
    fullScreen: "fullScreen",
  };
  return [...new Set(shown.flatMap((control) => drawn[control] ?? []))];
}

/**
 * Answers a press as the overlay's state says (overlayAnswer): showing or hiding, a seek, play or
 * pause, focus moved, the offer pressed; a press taken is no one else's. Focus on the offer in the
 * convenience area, Up next or Still watching, leaves it OK and Back while the rest is hidden. + and
 * − are the player's, the overlay only showing the volume they leave (onVolumeShown).
 */
function useOverlayPresses({
  state,
  setState,
  notePress,
  isTv,
  hasOffer,
  isMenuOpen,
  onVolumeShown,
  overlayRef,
  playRef,
  scrubRef,
  buttonsRef,
  convenienceRef,
  stageNow,
}: Omit<OverlayRefs, "videoRef" | "pictureRef"> & {
  /** The stage its presses work on as each comes (useStageNow). */
  readonly stageNow: () => PlayerStage | undefined;
  readonly state: OverlayState;
  readonly setState: (state: OverlayState) => void;
  readonly notePress: () => void;
  readonly isTv: boolean;
  readonly hasOffer: boolean;
  readonly isMenuOpen: boolean;
  readonly onVolumeShown: () => void;
}): void {
  // Nothing is focused onto the overlay as the film opens: it opens hidden (openedWith).
  const askFocusToScrub = useFocusOnceDrawn(scrubRef, false);
  const noteStep = useStepsTold(scrubRef);
  usePlayingLeavesPlay(playRef, stageNow, isTv);
  useMenuLeftAtFullScreenFocusesScrub(isMenuOpen, askFocusToScrub);
  useCommands(
    "document",
    (detail, event) => {
      const stage = stageNow();
      if (stage === undefined) {
        return;
      }
      const parts = overlayParts({ overlayRef, scrubRef, buttonsRef, convenienceRef }, hasOffer);
      const context = { ...pressContext(parts, stage, isTv), isMenuOpen };
      const answer = overlayAnswer(state, detail.command, context);
      setState(answer.state);
      notePress();
      if (answer.isOfferPressed === true) {
        offerOf(parts.convenience)?.click();
      }
      const hasSought = askStage(stage, answer, detail);
      if (hasSought) {
        noteStep();
      }
      if (answer.isVolumeShown === true) {
        onVolumeShown();
      }
      moveFocus(answer.focus, askFocusToScrub, stage.picture);
      if (answer.isTaken) {
        event.preventDefault();
      }
    },
    { isCapture: true },
  );
}

/** Makes the seek, or the play or pause, a press's answer asks of the stage; whether it sought. */
function askStage(
  stage: PlayerStage,
  answer: OverlayAnswer,
  asked: Parameters<PlayerStage["seekBy"]>[1],
): boolean {
  if (answer.isPlayPause === true) {
    stage.playPause();
  }
  if (answer.seekByMs === undefined) {
    return false;
  }
  stage.seekBy(answer.seekByMs, asked); // its seek names the arrow pressed
  return true;
}

/**
 * Tells the scrub bar of each seek an arrow made, so that it shows the picture of the place wherever
 * focus is (the film alone showing, focus is on the picture, not the slider): told once the scrub
 * bar the press showed is drawn. Returns the noting of one.
 */
function useStepsTold(scrubRef: RefObject<HTMLInputElement | null>): () => void {
  const [stepCount, setStepCount] = useState(0);
  useEffect(() => {
    if (stepCount > 0) {
      noteSteppedElsewhere(scrubRef.current);
    }
  }, [stepCount, scrubRef]);
  return () => {
    setStepCount((count) => count + 1);
  };
}

/**
 * Moves focus where a press's answer asks: to the scrub bar once drawn; to it at once, the press then
 * moving it on as if it had been there (D411); or to the picture, shown as the press's source shows.
 */
function moveFocus(
  focus: OverlayAnswer["focus"],
  askFocusToScrub: (isAtOnce?: boolean) => void,
  picture: HTMLElement,
): void {
  if (focus === "scrub") {
    askFocusToScrub();
  } else if (focus === "fromScrub") {
    askFocusToScrub(true);
  } else if (focus === "video") {
    // Down from the buttons (Q14), once the press is through.
    queueMicrotask(() => {
      focusThePicture(picture);
    });
  }
}

/**
 * Moves focus to the scrub bar as full screen changes with a menu open: the menu closes first, its
 * focus going back to its button, then focus goes on to the scrub bar (D407 §8, D410): on a Fire TV, Silk's Back leaves
 * full screen, no key the page hears (idiosyncrasies.md, a modal dialog removed while open).
 */
function useMenuLeftAtFullScreenFocusesScrub(
  isMenuOpen: boolean,
  askFocusToScrub: () => void,
): void {
  const toldRef = useLatest({ isMenuOpen, askFocusToScrub });
  useEffect(() => {
    const changed = (): void => {
      if (toldRef.current.isMenuOpen) {
        toldRef.current.askFocusToScrub();
      }
    };
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
    };
  }, [toldRef]);
}

/**
 * On a computer, a press of play that plays the film, OK's, Space's (player-commands.ts leaves Space
 * on a button to the button) or a mouse's, moves focus to the picture, so the overlay that focus in it
 * held hides on its time (D407 §6, Q14). Heard as play's click comes to it, before its own answer
 * plays the film, so whether the film was paused reads true; focus moves once the click is through.
 */
function usePlayingLeavesPlay(
  playRef: RefObject<HTMLButtonElement | null>,
  stageNow: () => PlayerStage | undefined,
  isTv: boolean,
): void {
  const stageNowRef = useLatest(stageNow);
  useEffect(() => {
    const play = playRef.current;
    if (isTv || play === null) {
      return undefined;
    }
    const pressed = (): void => {
      const stage = stageNowRef.current();
      if (stage?.isPaused === true) {
        queueMicrotask(() => {
          focusThePicture(stage.picture);
        });
      }
    };
    play.addEventListener("click", pressed, true);
    return () => {
      play.removeEventListener("click", pressed, true);
    };
  }, [playRef, stageNowRef, isTv]);
}

/**
 * The overlay's parts as a press finds them: itself, the scrub bar, the buttons' row, and the
 * convenience area while an offer is in it.
 */
interface OverlayParts {
  readonly overlay: HTMLElement | null;
  readonly scrub: HTMLElement | null;
  readonly buttons: HTMLElement | null;
  readonly convenience: HTMLElement | null;
}

/** The overlay's parts as a press finds them, the convenience area only while it holds an offer. */
function overlayParts(
  refs: Pick<OverlayRefs, "overlayRef" | "scrubRef" | "buttonsRef" | "convenienceRef">,
  hasOffer: boolean,
): OverlayParts {
  return {
    overlay: refs.overlayRef.current,
    scrub: refs.scrubRef.current,
    buttons: refs.buttonsRef.current,
    convenience: hasOffer ? refs.convenienceRef.current : null,
  };
}

/** What the overlay knows as a press comes: where focus is, and whether the film is paused. */
function pressContext(parts: OverlayParts, stage: PlayerStage, isTv: boolean): PressContext {
  const focused = document.activeElement;
  return {
    isPaused: stage.isPaused,
    isTelevision: isTv,
    isOnScrub: focused !== null && focused === parts.scrub,
    isOnButtons: parts.buttons?.contains(focused) === true,
    hasOffer: parts.convenience !== null,
    isOnOffer: parts.convenience?.contains(focused) === true,
    isFocusOutside: parts.overlay?.contains(focused) === false,
  };
}

/** The offer's own press in the convenience area: its first button, Up next's play or Continue. */
function offerOf(convenience: HTMLElement | null): HTMLButtonElement | null {
  return convenience?.querySelector("button") ?? null;
}

/**
 * Returns what asks focus onto the scrub bar (D410) once the overlay it opens is drawn: after React's
 * commit, not at the next frame, which a Fire TV ran before the commit, the control then without a
 * box to take focus (2026-11-02: OK opened the overlay with nothing focused). isAskedAtOnce asks it as
 * the overlay opens with the film: on a television focus is on a control while the overlay shows
 * (D407 §6). Asked with isAtOnce, it moves focus there now, the overlay shown already: the press
 * asking goes on to move it as if it had been there (D411).
 */
function useFocusOnceDrawn(
  scrubRef: RefObject<HTMLInputElement | null>,
  isAskedAtOnce: boolean,
): (isAtOnce?: boolean) => void {
  const [asked, setAsked] = useState(isAskedAtOnce ? 1 : 0);
  useEffect(() => {
    if (asked > 0) {
      focusWithTheBrowsersRing(scrubRef.current);
    }
  }, [asked, scrubRef]);
  return (isAtOnce = false) => {
    if (isAtOnce) {
      focusWithTheBrowsersRing(scrubRef.current); // drawn already, the press then moving it on (D411)
    } else {
      setAsked((count) => count + 1);
    }
  };
}

/**
 * How often the overlay looks whether its time is up, in ms: a quarter of the scrub bar's 1.5 s, so it
 * goes near its time. A justified constant.
 */
const hidingCheckMs = 250;

/**
 * Hides the overlay its time after the last press (hideAfter), a seek landing counting as one, so the
 * scrub bar stays its time after the film shows the new place; as it hides, focus in the overlay
 * moves to the offer in its convenience area, or else the video, so no hidden control holds it
 * (useFocusLeavesWhatHides). A menu open holds it (D407 §6), and so does the scrub bar held down
 * (hideAfter). A seek lands whether the film is held or not: the start gate pauses a playing film at
 * a seek to where too little is loaded and plays it on once enough is (start-gate.ts in the SDK), and
 * a landing heard only while the time ran left the overlay to hide as the picture came back. Returns
 * what notes a press, which renews the time.
 */
function useOverlayHiding({
  state,
  setState,
  isPaused,
  isMenuOpen,
  isScrubHeld,
  overlayRef,
  videoRef,
  pictureRef,
  convenienceRef,
}: Pick<OverlayRefs, "overlayRef" | "videoRef" | "pictureRef" | "convenienceRef"> & {
  readonly state: OverlayState;
  readonly setState: (state: OverlayState) => void;
  readonly isPaused: boolean;
  readonly isMenuOpen: boolean;
  readonly isScrubHeld: boolean;
}): () => void {
  const lastPressAtRef = useRef(0);
  const afterMs = hideAfter(state, { isPaused, isMenuOpen, isScrubHeld });
  // A menu closing and the scrub bar's lift count as a press: the overlay's time starts again from it.
  const isHeld = isMenuOpen || isScrubHeld;
  useEffect(() => {
    if (!isHeld) {
      lastPressAtRef.current = performance.now();
    }
  }, [isHeld]);
  useEffect(() => {
    const video = videoRef.current;
    const landed = (): void => {
      lastPressAtRef.current = performance.now();
    };
    video?.addEventListener("seeked", landed);
    return () => {
      video?.removeEventListener("seeked", landed);
    };
  }, [videoRef]);
  useEffect(() => {
    if (afterMs === undefined) {
      return undefined;
    }
    const timer = setInterval(() => {
      if (performance.now() - lastPressAtRef.current >= afterMs) {
        setState({ ...state, shown: "hidden" });
      }
    }, hidingCheckMs);
    return () => {
      clearInterval(timer);
    };
  }, [afterMs, state, setState]);
  useFocusLeavesWhatHides(state, { overlayRef, pictureRef, convenienceRef });
  return () => {
    lastPressAtRef.current = performance.now();
  };
}

/**
 * Moves focus out of what of the overlay hides as all of it but the scrub bar and the convenience
 * area hides, before the browser drops it to the page's body with the hidden control (Firefox did,
 * before an effect ran): to the offer there while one is on, so OK presses it (D407 §3), else to the
 * video. Focus already on the offer stays.
 */
function useFocusLeavesWhatHides(
  state: OverlayState,
  refs: Pick<OverlayRefs, "overlayRef" | "pictureRef" | "convenienceRef">,
): void {
  const { overlayRef, pictureRef, convenienceRef } = refs;
  useLayoutEffect(() => {
    const picture = pictureRef.current;
    const focused = document.activeElement;
    const isOnOffer = convenienceRef.current?.contains(focused) === true;
    if (state.shown === "full" || picture === null || isOnOffer) {
      return;
    }
    if (focused === document.body || overlayRef.current?.contains(focused) === true) {
      const offer = offerOf(convenienceRef.current);
      if (offer === null) {
        focusThePicture(picture);
      } else {
        focusWithTheBrowsersRing(offer);
      }
    }
  }, [state.shown, overlayRef, pictureRef, convenienceRef]);
}
