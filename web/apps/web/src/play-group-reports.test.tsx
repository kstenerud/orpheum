// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { reportEveryMs, stallAfterMs } from "@orpheum/player";
import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNavigation } from "./navigation.ts";
import {
  bodyField,
  buttonNamed,
  buttonWithText,
  leaveAsAGuest,
  click,
  mount,
  openTheSessionSheet,
  servedBy,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { playingVideo } from "./test-hidden.ts";
import { opened, places } from "./test-player-menus.tsx";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";
import { GroupFilmPage } from "./play-group.tsx";
import { IsAdminContext } from "./is-admin.ts";

/** The session's welcome to a device of member 2, the group playing nothing yet. */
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

/** The reports sent on the viewer's playback "t". */
function reportsOf(heard: readonly Heard[]): Heard[] {
  return heard.filter((each) => each.methodAndPath === "POST /playback/t/report");
}

/** The kinds of the events a report carried. */
function kindsOf(report: Heard | undefined): unknown[] {
  const events = report === undefined ? undefined : bodyField(report, "events");
  return Array.isArray(events)
    ? events.map((event: unknown) => bodyField({ methodAndPath: "", body: event }, "kind"))
    : [];
}

/**
 * A report saying where the video is and nothing else, as the one sent each reportEveryMs while it
 * plays: no event, no stall, no standstill.
 */
function isOnlyWhereItIs(report: Heard): boolean {
  return (
    kindsOf(report).length === 0 &&
    bodyField(report, "stalls") === undefined &&
    bodyField(report, "standstills") === undefined
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.localStorage.setItem(
    "orpheum.together.viewer",
    JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Plays the group's film on page, served for a viewer signed in by token (undefined for none), until
 * its first report; returns what the server heard, the page, and its video.
 */
async function playingTheGroupsFilm(
  page: JSX.Element,
  token: string | undefined,
): Promise<{
  readonly heard: Heard[];
  readonly mounted: Mounted;
  readonly video: HTMLVideoElement;
}> {
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const services = {
    ...servedBy(
      {
        ...iceOfSessionOne,
        "POST /together/playback": [200, directDecision({})],
        "POST /playback/t/report": [204, undefined],
        "POST /together/leave": [204, undefined],
        // Its interest in the film's chunks, said by its playback session (§4 B6).
        "PUT /playback/t/wants": [204, null],
        // A signed-in guest's own sound, sent with their ask (D598 §2).
        "GET /me/preferences": [200, { soundRangeMode: "full", isDialogueBoostOn: false }],
      },
      heard,
      token,
    ),
    navigation: createNavigation(fakePlace(token === undefined ? "/together" : "/play/5")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(withServices(page, services));
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(welcome);
  // The reports' interval on fake time, not the real clock's (rule 16).
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const playing = { state: "playing", positionMs: 70_000, rate: 1, fileId: 5 };
  await server.say({ type: "group", seq: 2, group: playing });
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("no film shown");
  }
  playingVideo(video, 70);
  await act(async () => {
    video.dispatchEvent(new Event("playing"));
    video.dispatchEvent(new Event("timeupdate"));
    await Promise.resolve();
  });
  await settleUntil(() => reportsOf(heard).length > 0);
  return { heard, mounted, video };
}

/**
 * Plays the group's film on page, served for a viewer signed in by token (undefined for none), along
 * for one report interval, and leaves it; returns the reports its player sent.
 */
async function watchedAlong(page: JSX.Element, token: string | undefined): Promise<Heard[]> {
  const { heard, mounted } = await playingTheGroupsFilm(page, token);
  // Along for a report interval: the stall and standstill watchers, on the same fake time, may say
  // the stand-in video stands still too, each in a report of its own.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(reportEveryMs);
  });
  await settleUntil(() => reportsOf(heard).some((report) => isOnlyWhereItIs(report)));
  const before = reportsOf(heard).length;
  mounted.unmount();
  await settleUntil(() => reportsOf(heard).length > before);
  return reportsOf(heard);
}

/** That reports are a playing viewer's: its start, where it is, and where it was left. */
function expectReportedAsOwnPlay(reports: readonly Heard[]): void {
  expect(kindsOf(reports[0])).toEqual(["started"]);
  expect(reports.slice(1, -1).some((report) => isOnlyWhereItIs(report))).toBe(true);
  const left = reports.at(-1);
  expect(kindsOf(left)).toEqual(["abandoned"]);
  // Where it was left, which the server keeps as the person's place, and from which their title
  // is watched (D370 §1).
  expect(left === undefined ? undefined : bodyField(left, "positionMs")).toBeGreaterThan(60_000);
}

describe("a Watch Together viewer's play, reported as a person's own is (D191 §2; the owner, 2026-12-04)", () => {
  it("is reported by a signed-in guest's player: its start, where it is each interval, and where it was left", async () => {
    expectReportedAsOwnPlay(
      await watchedAlong(
        <GroupFilmPage membership={{ sessionId: 1, credential: "viewer-credential" }} />,
        "token",
      ),
    );
  });

  it("is reported by a guest's by link alone too, whose membership may be a person's by another device: the server decides", async () => {
    expectReportedAsOwnPlay(await watchedAlong(<GuestsWayIn frame={linkGuestsFrame} />, undefined));
  });
});

describe("a Watch Together guest's menus, as the Play page's (D754 §6)", () => {
  /**
   * What the ⚙ and Audio & subtitles menus of page list (none where it has nothing to), as
   * places(). Data saver is listed only for a film on its ladder, which the direct one here is not.
   */
  async function menusOf(page: JSX.Element, token: string | undefined): Promise<string> {
    const { mounted } = await playingTheGroupsFilm(page, token);
    const listed = async (name: string): Promise<string> => {
      const menu = mounted.container.querySelector(`[aria-haspopup][aria-label^="${name}"]`);
      if (menu === null) {
        return `no ${name}`;
      }
      await opened(mounted, name);
      return places(mounted).join(" | ");
    };
    const settings = await listed("Settings");
    const tracks = await listed("Audio & subtitles");
    mounted.unmount();
    return `${settings} || ${tracks}`;
  }

  it("gives a signed-in guest Report a problem and Find subtitles", async () => {
    const shown = await menusOf(
      <GroupFilmPage membership={{ sessionId: 1, credential: "viewer-credential" }} />,
      "token",
    );
    expect(shown).toContain("Report a problem");
    expect(shown).toContain("Find subtitles");
  });

  it("gives an admin who is a signed-in guest the file's Sound timing in 🔊, an admin's for every film (D754 §3)", async () => {
    const { mounted } = await playingTheGroupsFilm(
      <IsAdminContext value>
        <GroupFilmPage membership={{ sessionId: 1, credential: "viewer-credential" }} />
      </IsAdminContext>,
      "token",
    );
    await opened(mounted, "Sound");
    expect(buttonNamed(mounted.container, "This file later")).toBeDefined();
    mounted.unmount();
  });

  it("gives a guest by link no Report a problem nor Find subtitles: each is kept as a person's", async () => {
    const shown = await menusOf(<GuestsWayIn frame={linkGuestsFrame} />, undefined);
    expect(shown).not.toContain("Report a problem");
    expect(shown).not.toContain("Find subtitles");
  });
});

describe("a Watch Together guest's Leave, which spends the membership their reports go by", () => {
  // Sent after, the film's last report needed a way to the core the spent membership's offer key
  // could no longer open, and the page said it had lost its server, not that the guest left
  // (staging at 390×844, 2026-12-20).
  it("reports where the film stands before it leaves, and nothing after", async () => {
    const { heard, mounted } = await playingTheGroupsFilm(
      <GuestsWayIn frame={linkGuestsFrame} />,
      undefined,
    );
    // Its Leave is the bar's session sheet's (D752 §4), opened by its pill.
    await openTheSessionSheet();
    const pressedAt = heard.length;
    await leaveAsAGuest(buttonWithText(document.body, "Leave"));
    await settleUntil(() => mounted.container.textContent.includes("You left the session."));
    // The film's end, and its last report, as the page leaves it (FilmUnderTheMembership).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(reportEveryMs);
    });
    const order = heard.map((each) => each.methodAndPath);
    const leftAt = order.indexOf("POST /together/leave");
    expect(leftAt).toBeGreaterThan(pressedAt);
    expect(order.slice(pressedAt, leftAt)).toContain("POST /playback/t/report");
    expect(order.slice(leftAt + 1).filter((each) => each.startsWith("POST /playback/"))).toEqual(
      [],
    );
    mounted.unmount();
  });
});

describe("a Watch Together guest's page whose player failed (playback-assembled-once.md §1.2 item 4, §4 B8)", () => {
  it("a failed guest page reports no stall", async () => {
    const { heard, mounted, video } = await playingTheGroupsFilm(
      <GuestsWayIn frame={linkGuestsFrame} />,
      undefined,
    );
    await act(async () => {
      video.dispatchEvent(new Event("error"));
      await Promise.resolve();
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      video.dispatchEvent(new Event("waiting"));
      await vi.advanceTimersByTimeAsync(stallAfterMs * 2);
    });
    vi.useRealTimers();
    const before = reportsOf(heard).length;
    mounted.unmount();
    await settleUntil(() => reportsOf(heard).length > before);
    expect(reportsOf(heard).filter((report) => bodyField(report, "stalls") !== undefined)).toEqual(
      [],
    );
  });
});

describe("a Watch Together viewer's stall, reported by the membership (D247 §2)", () => {
  it("reports a viewer's stall by the membership, and moves to the lower quality offered (D247 §2)", async () => {
    window.localStorage.setItem(
      "orpheum.together.viewer",
      JSON.stringify({ sessionId: 1, credential: "viewer-credential" }),
    );
    const offer = {
      url: "/api/v1/bytes/media/chunks/t/master.m3u8",
      startBitRateKbps: 1_242,
      qualityKbps: 700,
      height: 432,
      isBelowTheLowest: false,
      soundCarriedGainDb: 0,
      isReady: true,
      filmPictureKbps: 2_400,
      linkSharePercent: 70,
      steadiness: 0,
    };
    // The stall's report is answered with the lower quality, every other with no move: by what it
    // carries, not by its turn. A busy machine (make check, 2026-12-21 to 12-25) has the viewer say
    // playing again before its stall, a report more, which took the lower quality given the second
    // in turn: the player moved before its stall and never reported one.
    const answerToReport = (_query: URLSearchParams, body: unknown): Answer =>
      JSON.stringify(body).includes("stalls") ? [200, { lowerQuality: offer }] : [200, {}];
    const heard: Heard[] = [];
    const server = fakeTogetherServer();
    const services = {
      ...servedBy(
        {
          ...iceOfSessionOne,
          "POST /together/playback": [200, directDecision()],
          "POST /playback/t/report": answerToReport,
          "PUT /playback/t/wants": [204, null],
        },
        heard,
      ),
      navigation: createNavigation(fakePlace("/together")),
      openTogetherSocket: server.openSocket,
    };
    const mounted = await mount(withServices(<GuestsWayIn frame={linkGuestsFrame} />, services));
    // A guest back in the session taps through its first page (TapToContinue).
    await click(buttonWithText(mounted.container, "Tap to continue"));
    await server.accept();
    await server.say(welcome);
    await server.say({
      type: "group",
      seq: 2,
      group: { state: "playing", positionMs: 60_000, rate: 1, fileId: 5 },
    });
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    // Playing along, it runs out of data.
    Object.defineProperty(video, "paused", { value: false });
    // Its player is listening once its playback is answered: on a busy machine (make check-pr,
    // 2026-12-20) the playback is attached a turn after the video is drawn, and a stall fired before
    // it went unheard.
    await settleUntil(() => heard.some((each) => each.methodAndPath === "POST /together/playback"));
    // Answered is not yet listening: on a busier machine still (make check-pr, 2026-12-20) the stall
    // fired after the answer went unheard too. The playback's stall watch is attached in the step
    // that attaches its interest, which says the video's playing to the server: once a playing is
    // heard said, the stall's watch is there.
    const isInterestSaid = (): boolean =>
      heard.some((each) => each.methodAndPath === "PUT /playback/t/wants");
    const saysUntil = Date.now() + 12_000;
    while (!isInterestSaid() && Date.now() < saysUntil) {
      await act(async () => {
        video.dispatchEvent(new Event("playing"));
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
    await settleUntil(isInterestSaid);
    await act(async () => {
      // The stall's wait on fake time, not the real clock's (rule 16; the test audit, 2026-10-08).
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        video.dispatchEvent(new Event("playing"));
        video.dispatchEvent(new Event("waiting"));
        await vi.advanceTimersByTimeAsync(stallAfterMs + 50);
      } finally {
        vi.useRealTimers();
      }
    });
    // The report is a request the stall starts, heard a turn or more later on a busy machine (make
    // check, 2026-12-17): waited for, not read at once.
    const stallReport = (): Heard | undefined =>
      heard.find(
        (each) =>
          each.methodAndPath === "POST /playback/t/report" &&
          JSON.stringify(each.body).includes("stalls"),
      );
    await settleUntil(() => stallReport() !== undefined);
    const report = stallReport();
    expect(report?.body).toMatchObject({ stalls: [{ positionMs: 0 }] });
    expect(mounted.container.textContent).toContain(
      "Your connection could not keep up, so this moves to a lower quality: 432p, 0.7 Mb/s.",
    );
    mounted.unmount();
  });
});
