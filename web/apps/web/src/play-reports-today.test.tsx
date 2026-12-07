// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { ReportRefused, stallAfterMs } from "@orpheum/player";
import { act, useRef, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sendReport, usePlayState, useViewerReports } from "./play-state.ts";
import { ApiProblem } from "./problem.ts";
import { useServices } from "./services.tsx";
import {
  bodyField,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { playingVideo } from "./test-hidden.ts";
import { withServices } from "./test-services.tsx";

/**
 * What the Play page (P) and the Watch Together guest's page (W) send in their play reports and do
 * with the server's answers today, pinned before playback is assembled once
 * (playback-assembled-once.md phase 0). Each difference the plan's §1.2 names is an expectation here,
 * so a later phase changes it on purpose. P's reopen of a lost playback and its move to a lower
 * quality are play-state.test.ts's; its report body's, the same file's.
 */

/** What usePlayState hands back, as the test last saw it. */
type PlayState = ReturnType<typeof usePlayState>;

/** The Play page's reporting of the playback "m" on its video, its state told to seen. */
function PlayPagesReports({ seen }: { readonly seen: (state: PlayState) => void }): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { api } = useServices();
  seen(usePlayState(api, videoRef, { mediaToken: "m", resumePositionMs: 0, readLinkKbps: noLink }));
  // eslint-disable-next-line jsx-a11y-x/media-has-caption -- a stand-in for the player's element
  return <video ref={videoRef} />;
}

/** A guest's page's reporting of the playback "m" on its video, as together-viewer.tsx's. */
function GuestsReports(): JSX.Element {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { api } = useServices();
  useViewerReports(api, videoRef, { mediaToken: "m", readLinkKbps: noLink });
  // eslint-disable-next-line jsx-a11y-x/media-has-caption -- a stand-in for the player's element
  return <video ref={videoRef} />;
}

/** No measure of the link yet. */
function noLink(): undefined {
  return undefined;
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.useRealTimers();
});

/** Mounts page, the server answering its reports on "m" with reports; what it heard, and its video. */
async function mountedReporting(
  page: JSX.Element,
  reports: Answers[string],
): Promise<{
  readonly heard: Heard[];
  readonly video: HTMLVideoElement;
  readonly isPaused: () => boolean;
}> {
  const heard: Heard[] = [];
  const answers: Answers = {
    "POST /playback/m/report": reports,
    "PUT /playback/m/wants": [204, null],
    "DELETE /playback/m": [204, null],
  };
  mounted = await mount(withServices(page, servedBy(answers, heard)));
  const video = mounted.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  const isPaused = playingVideo(video, 60);
  return { heard, video, isPaused };
}

/** The numbers of the reports heard, in order. */
function reportNumbers(heard: readonly Heard[]): unknown[] {
  return heard
    .filter((each) => each.methodAndPath === "POST /playback/m/report")
    .map((each) => bodyField(each, "reportSeq"));
}

/**
 * The numbers of the reports heard, counted from the first as 1: a playback's reports are numbered on
 * from its last, per media token, across its reporters (reportSeqCounter, §1.2 item 10).
 */
function numbersFromFirst(heard: readonly Heard[]): number[] {
  const numbers = reportNumbers(heard).map(Number);
  const first = numbers[0] ?? 1;
  return numbers.map((number) => number - first + 1);
}

/** Dispatches each of events on video, letting what they start settle. */
async function dispatched(video: HTMLVideoElement, ...events: readonly string[]): Promise<void> {
  await act(async () => {
    for (const event of events) {
      video.dispatchEvent(new Event(event));
      await Promise.resolve();
    }
    for (let turn = 0; turn < 5; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  });
}

/** How sending one report on "m" ends when the server answers it with answer: "sent", or the failure. */
async function sendingEndsWith(answer: Answers[string]): Promise<unknown> {
  const { api } = servedBy({ "POST /playback/m/report": answer });
  const report = {
    reportSeq: 1,
    sentMonoMs: 0,
    positionMs: 0,
    positionReadMonoMs: 0,
    events: [],
    spans: [],
  };
  return await sendReport(api, { mediaToken: "m" }, report).then(
    () => "sent",
    (cause: unknown) => cause,
  );
}

/** A refusal saying the film's machine is away, as the core answers it (a 503). */
const nodeAway: Answers[string] = [
  503,
  {
    error: {
      code: "mediaUnreachable",
      message: "a note for developers",
      detail: { reason: "nodeAway", nodeName: "nas" },
    },
  },
];

describe("the Play page's reports answered, today (playback-assembled-once.md phase 0)", () => {
  it("pauses at the admin's stop, says its message, and reports no more (D243 §9)", async () => {
    let state: PlayState | undefined;
    const page = <PlayPagesReports seen={(seen) => (state = seen)} />;
    const { heard, video, isPaused } = await mountedReporting(page, [
      [200, { stop: { message: "Back soon" } }],
      [200, {}],
    ]);
    await dispatched(video, "playing");
    await settleUntil(() => state?.stopMessage !== undefined);
    expect(state?.stopMessage).toBe("Back soon");
    expect(isPaused()).toBe(true);
    await dispatched(video, "seeking");
    expect(reportNumbers(heard)).toEqual([1]);
  });

  it("waits through its film's machine away, a 503 it may pass (§1.2 item 11)", async () => {
    const away = await sendingEndsWith(nodeAway);
    expect(away instanceof ApiProblem && !(away instanceof ReportRefused)).toBe(true);
  });

  it("gives up on an answer that is not the core's and not a gateway's, a 500 (§1.2 item 11)", async () => {
    const foreign = await sendingEndsWith([500, "<html>"]);
    expect(foreign instanceof ReportRefused && foreign.cause instanceof ApiProblem).toBe(true);
  });
});

describe("a guest's page's reports answered, today (playback-assembled-once.md phase 0)", () => {
  it("plays on and reports on through the admin's stop, by design (§1.2 item 3)", async () => {
    const { heard, video, isPaused } = await mountedReporting(<GuestsReports />, [
      [200, { stop: { message: "Back soon" } }],
      [200, {}],
    ]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 2);
    expect(numbersFromFirst(heard)).toEqual([1, 2]);
    expect(isPaused()).toBe(false);
  });

  it("stops reporting a playback the server lost, and asks for none in its place (§1.2 item 7, B5 for the guest a question)", async () => {
    const { heard, video } = await mountedReporting(
      <GuestsReports />,
      refusal(404, "playbackGone"),
    );
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video, "seeking", "pause");
    expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /playback/m/report"]);
  });

  it("sends a report the server refused while updating again, under its own number", async () => {
    const { heard, video } = await mountedReporting(<GuestsReports />, [
      refusal(503, "migrating"),
      [200, {}],
    ]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 3);
    expect(numbersFromFirst(heard)).toEqual([1, 1, 2]);
  });

  it("numbers a playback's reports on from its last, across a remount of its player (§1.2 item 10)", async () => {
    const first = await mountedReporting(<GuestsReports />, [204, undefined]);
    await dispatched(first.video, "playing");
    await settleUntil(() => reportNumbers(first.heard).length === 1);
    mounted?.unmount();
    await settleUntil(() => reportNumbers(first.heard).length === 2); // where it was left
    const second = await mountedReporting(<GuestsReports />, [204, undefined]);
    await dispatched(second.video, "playing");
    await settleUntil(() => reportNumbers(second.heard).length === 1);
    expect(reportNumbers(second.heard)[0]).toBe(Number(reportNumbers(first.heard)[1]) + 1);
  });

  it("reports a stall knowing nothing of its player's failure (§1.2 item 4, awaiting §4 B8)", async () => {
    // useViewerReports is handed no failure: its stall watch's hasFailed is always false, where D533
    // §3 says a page whose player failed reports no stall.
    const { heard, video } = await mountedReporting(<GuestsReports />, [204, undefined]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    video.dispatchEvent(new Event("waiting"));
    vi.advanceTimersByTime(stallAfterMs);
    vi.useRealTimers();
    await settleUntil(() => heard.some((each) => bodyField(each, "stalls") !== undefined));
    const stalled = heard.find((each) => bodyField(each, "stalls") !== undefined);
    expect(stalled === undefined ? undefined : bodyField(stalled, "stalls")).toEqual([
      expect.objectContaining({ positionMs: 60_000 }),
    ]);
  });
});
