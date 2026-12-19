// SPDX-License-Identifier: MPL-2.0

/*
 * The control set on this device (control-set.ts, R90): what the overlay and the pad show for what
 * plays, its queue and this person's rights, the device read here.
 */

import { use } from "react";

import { PlayUpwardContext } from "./play-upward.ts";
import type { SequenceMoves } from "./player-control.ts";
import { peopleOf, useSessionVoice } from "./session-voice.ts";
import { type Control, type ControlForm, controlSet, placeOf, rightsOf } from "./control-set.ts";
import { useIsVolumeSettable } from "./film-volume.ts";
import { isThisHandheld } from "./handheld.ts";
import type { PlayerSource } from "./playback-target.ts";
import { useSessionOutput } from "./session-store.ts";

/**
 * The controls a surface shows for source on this device (controlSet, R90): what is not given a
 * Watch Together guest is not shown (R24, R45, rightsOf).
 */
export function useControlSet(of: {
  readonly source: PlayerSource;
  readonly isTv: boolean;
  readonly moves: SequenceMoves | undefined;
  readonly form: ControlForm;
  /** Whether the screen it plays on reports a level (R43); none, unsaid. */
  readonly hasLevel?: boolean | undefined;
}): readonly Control[] {
  // Undefined on a cast's receiver alone: a Watch Together guest's own film has one with no page
  // above it, so no Up, but the menus that hold its tracks (play-group-film.tsx's GuestsPage).
  const upward = use(PlayUpwardContext);
  const isVolumeSettable = useIsVolumeSettable();
  const voice = useSessionVoice();
  const output = useSessionOutput();
  return controlSet({
    ...placeOf(of.moves),
    rights: rightsOf(of.source),
    form: of.form,
    hasLevel: of.hasLevel === true,
    device: {
      isTelevision: of.isTv,
      isTouch: isThisHandheld(),
      isVolumeSettable,
      hasVoicesToMix: voice !== undefined && peopleOf(voice.snapshot).length > 0,
      isReceiver: upward === undefined,
      // A cast a receiver has taken and still says it has; one handing over plays here meanwhile.
      isCasting: output.where.kind === "another" && !output.where.isOver,
    },
  });
}
