// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { reportEveryMs } from "@orpheum/player";
import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createNavigation } from "./navigation.ts";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Heard,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { playingVideo } from "./test-hidden.ts";
import { GroupFilmPage, TogetherViewer } from "./together-viewer.tsx";

/** The session's welcome to a device of member 2, the group playing nothing yet. */
const welcome = {
  type: "welcome",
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
 * Plays the group's film on page, served for a viewer signed in by token (undefined for none), along
 * for one report interval, and leaves it; returns the reports its player sent.
 */
async function watchedAlong(page: JSX.Element, token: string | undefined): Promise<Heard[]> {
  const heard: Heard[] = [];
  const server = fakeTogetherServer();
  const services = {
    ...servedBy(
      {
        "POST /together/playback": [200, directDecision({})],
        "POST /playback/t/report": [204, undefined],
        // A signed-in guest's own sound, sent with their ask (D598 §2).
        "GET /me/preferences": [200, { soundRange: "full", isDialogueBoostOn: false }],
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
    expectReportedAsOwnPlay(await watchedAlong(<TogetherViewer />, undefined));
  });
});
