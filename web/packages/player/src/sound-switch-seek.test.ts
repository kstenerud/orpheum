// SPDX-License-Identifier: MPL-2.0

import { playerMovedItselfEvent } from "@orpheum/sdk/together-player-events";
import { describe, expect, it } from "vitest";

import { skippedByOf } from "./event-context.ts";
import { seekWhereItPlays } from "./sound-switch-seek.ts";

/** A video at 81.5 s, with what it was told and where it was sought, in order. */
function videoAt(isSeeking: boolean) {
  const heard: string[] = [];
  let at = 81.5;
  const media = {
    seeking: isSeeking,
    get currentTime() {
      return at;
    },
    set currentTime(seconds: number) {
      at = seconds;
      heard.push(`sought ${String(seconds)}`);
    },
    dispatchEvent: (event: Event) => {
      heard.push(`${event.type} ${String(skippedByOf(event))}`);
      return true;
    },
  };
  return { media, heard };
}

describe("a seek to where a video plays, for a sound switched in", () => {
  // A Chromecast played the old track over the new after a switch (the owner, staging, 2026-12-31).
  it("seeks to where it plays, told first as the player's own move for a sound switched in", () => {
    const { media, heard } = videoAt(false);
    const notes: string[] = [];
    seekWhereItPlays(media, (line) => notes.push(line));
    expect(heard).toEqual([`${playerMovedItselfEvent} soundSwitch`, "sought 81.5"]);
    expect(notes).toHaveLength(1);
  });

  it("leaves a seeking video be, its seek decoding afresh already", () => {
    const { media, heard } = videoAt(true);
    seekWhereItPlays(media, () => undefined);
    expect(heard).toEqual([]);
  });
});
