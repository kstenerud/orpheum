// SPDX-License-Identifier: MPL-2.0

import type { SubtitleStyle } from "@orpheum/player";

import { layoutNow } from "./layout-decision.ts";

/**
 * The style subtitles are drawn in when the person chose none, for the film or series nor as the
 * device's default (D658 §3): Simple on a television, whose browser cannot keep up with the Full
 * renderer, which it never runs unless the person chose it (or Automatic) themselves; Automatic
 * elsewhere.
 */
function builtInSubtitleStyle(isTelevision: boolean): SubtitleStyle {
  return isTelevision ? "simple" : "automatic";
}

/**
 * The style in effect (D658 §4): chosen, the server's word for the film's or series' style, else the
 * device's default; else this device's built-in one.
 */
export function subtitleStyleInEffect(
  chosen: SubtitleStyle | undefined,
  isTelevision: boolean = layoutNow().form === "television",
): SubtitleStyle {
  return chosen ?? builtInSubtitleStyle(isTelevision);
}
