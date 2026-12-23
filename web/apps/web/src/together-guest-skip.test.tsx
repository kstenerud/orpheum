// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { beforeEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { buttonWithText, click, fire, settleUntil } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { onTheGroupsFilm, welcome } from "./test-group-guest.tsx";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** Film 5's intro, a minute in, half a minute long. */
const segments: ReturnType<typeof directDecision>["segments"] = [
  { type: "intro", startMs: 60_000, endMs: 90_000 },
];

describe("a signed-in guest's skips (the owner, 2026-12-23)", () => {
  it("offers Skip intro to a guest the host lets seek, which seeks the group; none to one who may not (D471 §1)", async () => {
    const shown: string[] = [];
    for (const canSeek of [true, false]) {
      const { sockets, mounted } = await onTheGroupsFilm(<App />, {
        "POST /together/playback": [200, directDecision({ segments })],
        "POST /playback/t/report": [204, undefined],
        "PUT /playback/t/wants": [204, null],
      });
      const { session } = sockets;
      // The host's switches, as the roster gives them the guest Gran (D752 §7).
      const roster = (welcome["roster"] as readonly Record<string, unknown>[]).map((member) =>
        member["id"] === 2
          ? { ...member, rights: { canPlayPause: true, canSeek, canNext: false } }
          : member,
      );
      await session.say({ type: "roster", roster });
      const paused = { state: "paused", positionMs: 70_000, rate: 1, fileId: 5 };
      await session.say({ type: "group", seq: 2, group: paused });
      const video = mounted.container.querySelector("video");
      expect(video).not.toBe(null);
      if (video !== null) {
        Object.defineProperty(video, "duration", { configurable: true, get: () => 1200 });
        Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
        video.currentTime = 70;
      }
      await fire(video, new Event("timeupdate"));
      // Heard again with the film loaded where it stands: the guest's player is in step with it.
      await session.say({ type: "group", seq: 3, group: paused });
      const skip = buttonWithText(mounted.container, "Skip intro");
      shown.push(`canSeek ${String(canSeek)}: offered ${String(skip !== undefined)}`);
      if (skip !== undefined) {
        await click(skip);
        expect(video?.currentTime).toBe(90);
        await fire(video, new Event("seeking"));
        await settleUntil(() => session.heard.some((message) => message["command"] === "seek"));
        expect(session.heard.filter((message) => message["command"] === "seek")).toEqual([
          expect.objectContaining({ type: "command", command: "seek", positionMs: 90_000 }),
        ]);
      }
      mounted.unmount();
    }
    expect(shown).toEqual(["canSeek true: offered true", "canSeek false: offered false"]);
  });
});
