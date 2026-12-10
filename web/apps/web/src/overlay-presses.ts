// SPDX-License-Identifier: MPL-2.0

import { useEffect, useState, type RefObject } from "react";

import { focusAPlace, focusWithTheBrowsersRing } from "./focus-navigation.ts";
import { useCommands } from "./input-told.ts";
import { useLatest } from "./latest.ts";
import type { PlayerStage } from "./player-commands.ts";
import {
  overlayAnswer,
  type OverlayAnswer,
  type OverlayState,
  type PressContext,
} from "./player-overlay-state.ts";
import { noteSteppedElsewhere } from "./timeline-stepped.ts";

// How the player's overlay (player-overlay.tsx PlayerOverlay) answers a press: its state's answer
// made on the stage, focus moved where it asks, the scrub bar told of a step, and play's press on a
// computer leaving focus on the picture.

/**
 * What the overlay's parts hold: itself, play, the scrub bar, the buttons' row, the video (none over
 * another target), its picture and the convenience area.
 */
export interface OverlayRefs {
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
 * Answers a press as the overlay's state says (overlayAnswer): showing or hiding, a seek, play or
 * pause, focus moved, the offer pressed; a press taken is no one else's. Focus on the offer in the
 * convenience area, Up next or Still watching, leaves it OK and Back while the rest is hidden. + and
 * − are the player's, the overlay only showing the volume they leave (onVolumeShown).
 */
export function useOverlayPresses({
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
      if (hasSought || answer.isPlayersSeek === true) {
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
 * Tells the scrub bar of each seek an arrow or a seeking key made, so that it shows the picture of the place wherever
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
      focusAPlace(picture);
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
          focusAPlace(stage.picture);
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
export function offerOf(convenience: HTMLElement | null): HTMLButtonElement | null {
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
