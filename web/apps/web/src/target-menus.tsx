// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";

import { noOverlay, RemoteMenus } from "./cast-remote-choices.tsx";
import type { PlaybackTarget } from "./playback-target.ts";
import { PlayerMenus } from "./player-menus.tsx";
import type { Control } from "./control-set.ts";

/** No control of the bar's: a castee's menus, or a page that names none. */
const noControls: readonly Control[] = [];

/**
 * The menus over the playback target (D555 §8, §10), the one entry point the Play page's bar and
 * overlay and the cast's remote draw, so no page chooses its menus by what plays. They are drawn from
 * the target's choices: over the video here, its tracks (PlayerMenus), 🔊 its sound where the bar
 * shows it and its Sound rows; over a castee, what it says of its sound and its picture, each choice
 * sent to it (RemoteMenus, D434), its 🔊 the castee's film level wherever it says one (D820 §1): the
 * Voices ↔ Film slider while this page is in a Watch Together session with others' voices to mix
 * (the owner, 2026-11-26: "merged into the volume button in the bottom bar"), the film's slider alone
 * otherwise; then the receiver's Sound rows. A choice the target has no use for is not
 * drawn, and a menu with nothing the castee says is not drawn. 💬 is one body over the target's
 * tracks (AudioAndSubtitlesMenu, D903 §2); the rest stay two until the video here says its sound
 * and picture as a castee does, which the receiver's command core moving into a package gives (the
 * rework plan, phase 3).
 */
export function TargetMenus(props: {
  readonly target: PlaybackTarget;
  /**
   * The controls this device's bar or overlay shows (controlSet): which menus over the video here
   * are drawn, none of the bar's by default. A castee's are what it says.
   */
  readonly shown?: readonly Control[] | undefined;
  /** Told whether a menu is open, for an overlay to hold its time (D407 §6). */
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element {
  const { target } = props;
  const { choices } = target;
  const onOpenChange = props.onOpenChange ?? noOverlay;
  if (choices.kind === "castee") {
    return (
      <RemoteMenus
        playback={choices.playback}
        connection={choices.connection}
        tracks={target.tracks}
        report={choices.report}
        sound={target.sound}
        onOpenChange={onOpenChange}
      />
    );
  }
  return (
    <PlayerMenus
      videoRef={choices.videoRef}
      shown={props.shown ?? noControls}
      sound={target.sound}
      tracks={target.tracks}
      onOpenChange={onOpenChange}
    />
  );
}
