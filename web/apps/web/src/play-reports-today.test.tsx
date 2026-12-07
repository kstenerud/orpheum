// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { ReportRefused, stallAfterMs } from "@orpheum/player";
import { act, useLayoutEffect, useRef, useState, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sendReport, usePlayState } from "./play-state.ts";
import { ApiProblem } from "./problem.ts";
import { useServices } from "./services.tsx";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { playingVideo } from "./test-hidden.ts";
import { withServices } from "./test-services.tsx";
import { useGroupFilmPlayback } from "./together-film-session.ts";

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

/**
 * A guest's page's reporting of the group's film, decided as the playback "m", on its kept video, as
 * together-viewer.tsx's (useGroupFilmPlayback): its player a slot the video is placed in, remounted
 * at the press of Remount, and its state shown on the slot.
 */
function GuestsReports(): JSX.Element {
  const [keptVideo] = useState(() => document.createElement("video"));
  const [round, setRound] = useState(0);
  const { shown } = useGroupFilmPlayback({
    credential: "membership",
    keptVideo,
    sound: asTheFilmIs,
    startOf: () => ({ asked: {}, isAheadOfPlayingGroup: false }),
    movedTo: () => {
      throw new Error("no move down here");
    },
  });
  return (
    <>
      <VideoSlot key={round} video={keptVideo} state={shown.state} />
      <button
        type="button"
        onClick={() => {
          setRound((before) => before + 1);
        }}
      >
        Remount
      </button>
    </>
  );
}

/** A guest's sound as the film is, kept nowhere. */
const asTheFilmIs = {
  read: () => Promise.resolve({ soundRange: "full", isDialogueBoostOn: false } as const),
  keep: () => Promise.resolve(),
};

/** The slot the guest's player places its kept video in, as the film player's KeptVideo does. */
function VideoSlot(props: {
  readonly video: HTMLVideoElement;
  readonly state: string;
}): JSX.Element {
  const slotRef = useRef<HTMLDivElement>(null);
  const { video } = props;
  useLayoutEffect(() => {
    slotRef.current?.append(video);
    return () => {
      video.remove();
    };
  }, [video]);
  return <div ref={slotRef} data-state={props.state} />;
}

/**
 * Mounts the guest's page, the core deciding the group's film as "m" and each ask after as "m2", and
 * answering its reports on "m" with reports; once its playback is attached, what it heard, its video.
 */
async function mountedGuest(reports: Answers[string]): Promise<{
  readonly heard: Heard[];
  readonly video: HTMLVideoElement;
  readonly isPaused: () => boolean;
}> {
  const heard: Heard[] = [];
  const answers: Answers = {
    "POST /together/playback": [
      [200, directDecision({ mediaToken: "m" })],
      [200, directDecision({ mediaToken: "m2" })],
    ],
    "POST /playback/m/report": reports,
    "POST /playback/m2/report": [204, undefined],
    "PUT /playback/m/wants": [204, null],
    "PUT /playback/m2/wants": [204, null],
  };
  mounted = await mount(withServices(<GuestsReports />, servedBy(answers, heard)));
  const page = mounted.container;
  await settleUntil(() => page.querySelector('[data-state="loaded"]') !== null);
  const video = page.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  const isPaused = playingVideo(video, 60);
  return { heard, video, isPaused };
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
  it("plays on and reports on through a stop an older core may answer, which nothing obeys (D643)", async () => {
    const page = <PlayPagesReports seen={() => undefined} />;
    const { heard, video, isPaused } = await mountedReporting(page, [
      [200, { stop: { message: "Back soon" } }],
      [200, {}],
    ]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video); // the stop answered
    expect(isPaused()).toBe(false);
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 2);
    expect(reportNumbers(heard)).toEqual([1, 2]);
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

describe("a guest's page's reports answered, in its playback session (playback-assembled-once.md phase 3b)", () => {
  it("plays on and reports on through a stop an older core may answer (D643)", async () => {
    const { heard, video, isPaused } = await mountedGuest([
      [200, { stop: { message: "Back soon" } }],
      [200, {}],
    ]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video); // the stop answered
    // Before the seek, which its start gate holds where too little is loaded (start-gate.ts).
    expect(isPaused()).toBe(false);
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 2);
    expect(numbersFromFirst(heard)).toEqual([1, 2]);
  });

  it("stops reporting a playback the server lost, and asks for the group's film again in its place (§1.2 item 7, §4 B5)", async () => {
    const { heard, video } = await mountedGuest(refusal(404, "playbackGone"));
    await dispatched(video, "playing");
    await settleUntil(
      () => heard.filter((each) => each.methodAndPath === "POST /together/playback").length === 2,
    );
    await dispatched(video, "seeking", "pause");
    const asked = heard
      .map((each) => each.methodAndPath)
      .filter((each) => each.startsWith("POST /"));
    expect(asked.slice(0, 3)).toEqual([
      "POST /together/playback",
      "POST /playback/m/report",
      "POST /together/playback",
    ]);
    expect(asked.slice(3)).toContain("POST /playback/m2/report");
    expect(asked.slice(3).every((each) => each === "POST /playback/m2/report")).toBe(true);
  });

  it("sends a report the server refused while updating again, under its own number", async () => {
    const { heard, video } = await mountedGuest([refusal(503, "migrating"), [200, {}]]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 3);
    expect(numbersFromFirst(heard)).toEqual([1, 1, 2]);
  });

  it("numbers a playback's reports on from its last, across a remount of its player (§1.2 item 10)", async () => {
    const { heard, video } = await mountedGuest([204, undefined]);
    await dispatched(video, "playing");
    await settleUntil(() => reportNumbers(heard).length === 1);
    await click(buttonWithText(mounted?.container ?? document.body, "Remount"));
    await dispatched(video, "seeking");
    await settleUntil(() => reportNumbers(heard).length === 2);
    expect(reportNumbers(heard)).toEqual([1, 2]);
  });

  it("reports the stall of a player that has not failed (§1.2 item 4, §4 B8)", async () => {
    // The guest page's player that failed reports none (together-viewer-reports.test.tsx).
    const { heard, video } = await mountedGuest([204, undefined]);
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
