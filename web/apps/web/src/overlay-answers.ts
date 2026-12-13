// SPDX-License-Identifier: MPL-2.0

import { use, useState } from "react";

import { useHeldDown } from "./held-down.ts";
import { isOnTelevision } from "./input-mode.ts";
import { useLatest } from "./latest.ts";
import { useOverlayHiding } from "./overlay-hiding.ts";
import { useOverlayPresses, type OverlayRefs } from "./overlay-presses.ts";
import { usePauseMark, type PauseMark } from "./pause-mark.ts";
import { useStageNow } from "./overlay-stage.ts";
import type { PlaybackTarget } from "./playback-target.ts";
import { usePlayersControls } from "./player-commands.ts";
import { afterPictureTap, type OverlayState } from "./player-overlay-state.ts";
import { useAnswersPictureTaps, useOpensAtThePointer, type SeekFeedback } from "./player-taps.ts";
import type { SideTaps } from "./side-taps.ts";
import { useStartRefused } from "./start-refused.ts";
import { CommandRightsContext, useVideoTarget } from "./video-target.ts";
import { useVolumeShown } from "./volume-shown.ts";

// What the full-screen overlay (player-overlay.tsx) shows and how it answers a mouse, a press and
// time: its state, the film it reads, and the signs it draws over the picture (over-the-picture.tsx).

/** The signs drawn over the picture (OverThePicture), as the overlay has them. */
export interface PictureSigns {
  readonly isVolumeShown: boolean;
  readonly seekFeedback: SeekFeedback | undefined;
  /** Whether the browser refused the film's start and it has not played since (useStartRefused). */
  readonly isStartRefused: boolean;
  /** The pause mark, a moment as the film pauses with the overlay not all showing (D701 §2). */
  readonly pauseMark: PauseMark | undefined;
}

/**
 * What the overlay shows and how it answers: its state, what a mouse, a press and time do to it,
 * and the film it reads; it is the player's own controls for that film (usePlayersControls).
 */
export function useOverlay(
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
    // The element the overlay is drawn over (inset 0, player-overlay.css), not a picture rectangle
    // measured apart, so the area and the overlay cannot drift (D701 §5): the video, its black bars
    // and the overlay's own controls.
    () => refs.overlayRef.current?.parentElement ?? null,
  );
  const volume = useVolumeShown();
  const presses = { state, setState, isTv, hasOffer, isMenuOpen, onVolumeShown: volume.show };
  useOverlayPresses({ ...presses, notePress, stageNow, ...refs });
  usePlayersControls(refs.overlayRef, refs.pictureRef);
  const isStartRefused = useStartRefused(refs, () => {
    setState({ shown: "full", shownBy: isTv ? "remote" : "pointer" });
  });
  const pauseMark = usePauseMark(refs.videoRef, state.shown);
  const signs = {
    isVolumeShown: volume.isShown,
    seekFeedback: feedback,
    isStartRefused,
    pauseMark,
  };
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
