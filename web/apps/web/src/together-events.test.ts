// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { readTogetherMessage, type GroupEvent, type GroupView } from "@orpheum/sdk/together";
import { describe, expect, it } from "vitest";

import { i18n } from "./i18n.ts";
import { clockText } from "./date-time-text.ts";
import { groupEventText } from "./together-events.ts";

const roster = [{ id: 1, name: "Karl", joinOrder: 0, isHost: true, devices: [] }];

function group(event: GroupEvent | undefined, byMemberId?: number, seekedFromMs = 0): GroupView {
  return {
    state: "paused",
    positionMs: 2_472_000,
    rate: 1,
    fileId: 5,
    event,
    byMemberId,
    seekedFromMs,
    isHeldPlaying: false,
  };
}

describe("the group's changes as named events (D188)", () => {
  it("names who did it, and where, in the viewer's words", () => {
    expect(groupEventText(i18n.t, group("paused", 1), { roster, youId: undefined })).toBe(
      "Karl paused at 41:12",
    );
    expect(groupEventText(i18n.t, group("seeked", 1, 723_000), { roster, youId: undefined })).toBe(
      "Karl jumped from 12:03 to 41:12",
    );
    expect(groupEventText(i18n.t, group("everyoneLeft", 0), { roster, youId: undefined })).toBe(
      "Everyone's screen left; paused at 41:12",
    );
    expect(groupEventText(i18n.t, group("leaderPlays", 1), { roster, youId: undefined })).toBe(
      "Karl's screen plays from 41:12",
    );
  });

  it("says a group everyone's screen left while it played is held, and plays on as one is back (D375)", () => {
    const parsed = readTogetherMessage(
      JSON.stringify({
        type: "group",
        group: {
          state: "paused",
          positionMs: 2_472_000,
          rate: 1,
          fileId: 7,
          event: "everyoneLeft",
          isHeldPlaying: true,
        },
      }),
    );
    const held =
      parsed.outcome === "read" && parsed.message.type === "group"
        ? parsed.message.group
        : undefined;
    expect(held?.isHeldPlaying).toBe(true);
    expect(held && groupEventText(i18n.t, held, { roster, youId: undefined })).toBe(
      "Everyone's screen left; held at 41:12, and plays on when a screen is back",
    );
    expect(groupEventText(i18n.t, group("resumedOnReturn", 1), { roster, youId: undefined })).toBe(
      "Karl's screen is back; playing on from 41:12",
    );
  });

  it("says whose screen, the session's leader, the group waits for (D371 §1)", () => {
    const parsed = readTogetherMessage(
      JSON.stringify({
        type: "group",
        group: {
          state: "waiting",
          positionMs: 2_472_000,
          rate: 1,
          fileId: 7,
          event: "waitingFor",
          byMemberId: 1,
        },
      }),
    );
    const waiting =
      parsed.outcome === "read" && parsed.message.type === "group"
        ? parsed.message.group
        : undefined;
    expect(waiting && groupEventText(i18n.t, waiting, { roster, youId: undefined })).toBe(
      "Waiting for Karl's player at 41:12",
    );
  });

  it("says nothing of an event it does not know, or of none", () => {
    const unknown = readTogetherMessage(
      JSON.stringify({
        type: "group",
        group: {
          state: "paused",
          positionMs: 0,
          rate: 1,
          fileId: 7,
          event: "danced",
          byMemberId: 1,
        },
      }),
    );
    const unknownGroup =
      unknown.outcome === "read" && unknown.message.type === "group"
        ? unknown.message.group
        : undefined;
    expect(unknownGroup?.event).toBeUndefined();
    expect(
      unknownGroup === undefined
        ? "none"
        : groupEventText(i18n.t, unknownGroup, { roster, youId: undefined }),
    ).toBeUndefined();
    expect(groupEventText(i18n.t, group(undefined), { roster, youId: undefined })).toBeUndefined();
  });

  it("reads a place past the first hour with its hours", () => {
    expect(clockText(3_723_000, "en")).toBe("1:02:03");
    expect(clockText(5000, "en")).toBe("0:05");
  });
});
