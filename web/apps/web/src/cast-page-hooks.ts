// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of cast-page.tsx, kept apart from its view so that another view layer can take them (D895). */

import { useRef, type RefObject } from "react";
import type { CasteeTarget } from "./castee-target.ts";
import type { Control } from "./control-set.ts";
import { useControlSet } from "./control-set-here.ts";
import { layoutNow } from "./layout-decision.ts";
import { useStageNow } from "./overlay-stage.ts";
import type { PlaybackTarget } from "./playback-target.ts";
import type { SequenceMoves } from "./player-control.ts";
import { useStageCommands } from "./player-commands.ts";
import { remoteSoundMovesOf, type RemoteSoundMoves } from "./remote-pad-model.ts";

/**
 * The castee's stage holds no video: its presses, keys and commands go to the castee, its target.
 */
export const noVideo: RefObject<HTMLVideoElement | null> = { current: null };

/**
 * Works the Play page's keys and commands on the castee as on the video (D555 §8), the stage the
 * returned ref holds its picture: nothing taken while it is not heard (D555 §6).
 */
export function useCasteeCommands(target: PlaybackTarget): RefObject<HTMLDivElement | null> {
  const stageRef = useRef<HTMLDivElement>(null);
  useStageCommands(useStageNow({ videoRef: noVideo, pictureRef: stageRef }, target));
  return stageRef;
}

/**
 * The pad's volume over the castee's level: "awaited" while the castee has said no sound at all,
 * the row drawn waiting (RemotePad), then its moves, or none where it says it has no level.
 */
function casteeSoundMovesOf(
  target: CasteeTarget,
  onShown: () => void,
): RemoteSoundMoves | "awaited" | undefined {
  return target.sound === undefined && target.choices.playback?.sound === undefined
    ? "awaited"
    : remoteSoundMovesOf(target.sound, onShown);
}

/**
 * The castee's pad (R43): its controls, its volume where the TV reports a level, the volume shown
 * a moment as the pad sets it (onShown).
 */
export function useCasteePad(
  target: CasteeTarget,
  moves: SequenceMoves | undefined,
  onShown: () => void,
): {
  readonly moves: SequenceMoves | undefined;
  readonly shown: readonly Control[];
  readonly sound: RemoteSoundMoves | "awaited" | undefined;
} {
  const shown = useControlSet({
    source: target,
    isTv: layoutNow().form === "television",
    moves,
    form: "pad",
    hasLevel: target.sound !== undefined,
  });
  return { moves, shown, sound: casteeSoundMovesOf(target, onShown) };
}
