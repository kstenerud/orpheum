// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Watch Together and the bar's film, for privacy (D787 §6): a host starting with nothing playing
 * removes it, one starting while a film plays keeps it; a signed-in guest's own goes as they arrive,
 * the group's in its place; and a film removed never comes back.
 */

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { createNavigation } from "./navigation.ts";
import { useNotesPlaybackHere } from "./playing-here.ts";
import { SessionSheet } from "./session-sheet.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne, theSheetsDevices } from "./test-together.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";
import { WhoseFilm } from "./together-guest-play.tsx";
import { haveBackSessionsListed, moveGuestPartHere } from "./together-mine.ts";
import { forgetMembership, keepMembership } from "./together-storage.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** A Play page of this tab playing its own film by playback 7, where isPlaying; else none. */
function PlayingHere(props: { readonly isPlaying: boolean }): null {
  useNotesPlaybackHere(props.isPlaying ? 7 : undefined);
  return null;
}

/** Starts session 3 by the session sheet's invite, a film playing in this tab where isPlaying. */
async function startASession(isPlaying: boolean): Promise<void> {
  const karl = { id: 1, name: "Karl", isHost: true };
  const details = { sessionId: 3, links: [], members: [karl] };
  const services = servedBy(
    {
      ...theSheetsDevices,
      "POST /together": [
        200,
        { sessionId: 3, membershipCredential: "host-credential", isNew: true, details },
      ],
      "GET /together/3": [200, details],
      "POST /together/3/links": [201, { linkId: 4, secret: "defghjkmnpqrstvwxyz0123456789" }],
    },
    [],
    "token",
  );
  const sheet: JSX.Element = (
    <>
      <PlayingHere isPlaying={isPlaying} />
      <SessionSheet section="watchingWith" onClose={() => undefined} />
    </>
  );
  mounted = await mount(withServices(sheet, services));
  await click(buttonWithText(document.body, "Invite someone"));
  await enter(document.querySelector(".watch-together__invite input"), "Grandma");
  await submit(document.querySelector(".watch-together__invite form"));
  expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
}

describe("a host starting a session and the bar's film (D787 §6)", () => {
  it("removes the bar's film where the host starts with nothing playing, and it does not come back as the session ends", async () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    await startASession(false);
    expect(readDeviceFilm()).toBeUndefined();
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("keeps the bar's film where the host starts while a film plays here, and after the session", async () => {
    putDeviceFilm({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    await startASession(true);
    expect(readDeviceFilm()).toEqual({ fileId: 3, itemId: 10, playCountAtStart: 1 });
    act(() => {
      forgetMembership(tabStorage(), "host");
    });
    expect(readDeviceFilm()?.fileId).toBe(3);
  });
});

/** The guest's own film, in the bar before they arrive. */
const guestsOwn = { fileId: 3, itemId: 10, playCountAtStart: 1 };

describe("a signed-in guest and the bar's film (D787 §6)", () => {
  it("removes the guest's own film as they join, for good: the session's end brings it not back", () => {
    putDeviceFilm(guestsOwn);
    keepMembership(browserStorage(), "viewer", { sessionId: 1, credential: "viewer-credential" });
    expect(readDeviceFilm()).toBeUndefined();
    forgetMembership(browserStorage(), "viewer");
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("removes the guest's own film as their part moves to this device", async () => {
    putDeviceFilm(guestsOwn);
    const { api } = servedBy(
      {
        "POST /together/7/part-here": [
          200,
          { sessionId: 7, memberId: 9, membershipCredential: "moved-here", locator: "here" },
        ],
      },
      [],
      "token",
    );
    expect(await moveGuestPartHere(api, { sessionId: 7, move: "moveHere" }, "key")).toBe(true);
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("removes the guest's own film as the server's list has their membership back on this device", () => {
    putDeviceFilm(guestsOwn);
    haveBackSessionsListed([
      { sessionId: 7, memberId: 9, isHost: false, membershipCredential: "had-back" },
    ]);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toContain("had-back");
    expect(readDeviceFilm()).toBeUndefined();
  });

  it("keeps the group's film where the membership already kept is kept again", () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 1, credential: "viewer-credential" });
    putDeviceFilm({ fileId: 5, itemId: 20 });
    keepMembership(browserStorage(), "viewer", { sessionId: 1, credential: "viewer-credential" });
    expect(readDeviceFilm()?.fileId).toBe(5);
  });

  it("puts the group's film, the host's, in the bar as it plays, where it stays after the guest leaves", async () => {
    putDeviceFilm(guestsOwn);
    keepMembership(browserStorage(), "viewer", { sessionId: 1, credential: "viewer-credential" });
    const server = fakeTogetherServer();
    const plays = { itemId: 20, kind: "film", libraryId: 1 } as const;
    mounted = await mount(
      withServices(<WhoseFilm fileId={5} own={<p>own film</p>} />, {
        ...servedBy(
          {
            ...iceOfSessionOne,
            "POST /together/playback": [200, directDecision({ plays })],
            "GET /items/20": [200, { id: 20, name: "Metropolis", playCount: 2 }],
            "GET /me/preferences": [200, { isDialogueBoostOn: false, isAutoplayOn: true }],
          },
          [],
          "token",
        ),
        navigation: createNavigation(fakePlace("/play/5")),
        openTogetherSocket: server.openSocket,
      }),
    );
    await server.accept();
    await server.say({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      sessionId: 1,
      memberId: 2,
      deviceId: 8,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5 },
      roster: [
        { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
        { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
      ],
    });
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    await settleUntil(() => readDeviceFilm()?.playCountAtStart !== undefined);
    expect(readDeviceFilm()).toEqual({ fileId: 5, itemId: 20, playCountAtStart: 2 });
    mounted.unmount();
    mounted = undefined;
    forgetMembership(browserStorage(), "viewer");
    expect(readDeviceFilm()?.fileId).toBe(5);
  });
});

describe("a guest by link and the bar's film (D787 §6)", () => {
  it("never stores the group's film as this device's, so the bar is empty after they leave", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 1, credential: "viewer-credential" });
    const server = fakeTogetherServer();
    const plays = { itemId: 20, kind: "film", libraryId: 1 } as const;
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(<GuestsWayIn frame={linkGuestsFrame} />, {
        ...servedBy(
          {
            ...iceOfSessionOne,
            "POST /together/playback": [200, directDecision({ plays, titleName: "Metropolis" })],
            "GET /items/20": [200, { id: 20, name: "Metropolis", playCount: 2 }],
          },
          heard,
        ),
        navigation: createNavigation(fakePlace("/together")),
        openTogetherSocket: server.openSocket,
      }),
    );
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say({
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
    });
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "paused", positionMs: 0, rate: 1, fileId: 5, event: "paused", byMemberId: 1 },
    });
    // The group's film plays (its name is not drawn over it, as the own Play page's is not).
    await settleUntil(
      () => (mounted?.container.querySelector(".film-player__stage video") ?? null) !== null,
    );
    expect(heard.some((each) => each.methodAndPath === "GET /items/20")).toBe(false);
    expect(window.localStorage.getItem("orpheum.film.thisDevice")).toBeNull();
    mounted.unmount();
    mounted = undefined;
    forgetMembership(browserStorage(), "viewer");
    expect(readDeviceFilm()).toBeUndefined();
  });
});
