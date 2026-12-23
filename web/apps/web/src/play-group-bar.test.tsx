// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { beforeEach, describe, expect, it } from "vitest";

import { createNavigation } from "./navigation.ts";
import { buttonWithText, click, leaveAsAGuest, mount, servedBy, settleUntil } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { GuestsWayIn } from "./play-join.tsx";
import { SessionSheet } from "./session-sheet.tsx";

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a Watch Together guest by link's page, the revamped one (D752 §4)", () => {
  it("draws no top bar of its own, its session's controls the bar's sheet's, whose Leave ends the session here, not at home", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const server = fakeTogetherServer();
    const place = fakePlace("/together");
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision({ titleName: "Metropolis" })],
          "POST /together/leave": [204, null],
          "POST /playback/t/report": [204, undefined],
        },
        [],
      ),
      navigation: createNavigation(place),
      openTogetherSocket: server.openSocket,
    };
    // The bar's sheet, drawn open beside the page as the pill opens it.
    const sheet = <SessionSheet section="watchingWith" onClose={() => undefined} />;
    const mounted = await mount(withServices(<GuestsWayIn bar={sheet} />, services));
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    // No mark, no name shown, no Cast or Leave beside the film: the heading is said alone.
    expect(mounted.container.querySelector("header")).toBeNull();
    expect(mounted.container.querySelector("img[alt='Orpheum']")).toBeNull();
    const heading = mounted.container.querySelector("h1");
    expect(heading?.textContent).toBe("Watching together");
    expect(heading?.classList.contains("together-viewer__heading--said")).toBe(true);
    // One Leave, the sheet's.
    const leaves = [...document.querySelectorAll("button")].filter(
      (each) => each.textContent === "Leave",
    );
    expect(leaves.map((each) => each.closest("dialog") !== null)).toEqual([true]);
    await leaveAsAGuest(leaves[0]);
    // Their page says they left, as their own page's Leave did, not home, which is not theirs.
    await settleUntil(() => mounted.container.textContent.includes("You left the session."));
    expect(place.location.pathname).toBe("/together");
    mounted.unmount();
  });
});
