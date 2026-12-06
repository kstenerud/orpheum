// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import {
  playerFoundUnplayableEvent,
  playerOwnSoundGivenUpEvent,
  ReportRefused,
  steadinessNoter,
} from "@orpheum/player";
import { startGateOf } from "@orpheum/sdk";
import { act, createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { Play, PlayView } from "./play.tsx";
import { directDecision } from "./test-fixtures.ts";
import { sendReport, tellUnplayable, whenCopyGivenUp } from "./play-state.ts";
import { decisionTimesKept, decisionTimesOf, noteDecisionTimes } from "./decision-times.ts";
import { ApiProblem } from "./problem.ts";
import { testServices } from "./test-services.tsx";
import {
  mount,
  refusal,
  servedBy,
  settleUntil,
  unreachable,
  type Answer,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** One report, as the player sends it. */
const report = {
  reportSeq: 1,
  sentMonoMs: 5000,
  positionMs: 1200,
  positionReadMonoMs: 5000,
  events: [{ kind: "paused" as const, positionMs: 1200, happenedMonoMs: 5000 }],
  spans: [],
};

/** How sending a report fails when the server answers it so, or "sent". */
async function sendingFailsWith(answer: Answers[string]): Promise<unknown> {
  const { api } = servedBy({ "POST /playback/abc/report": answer });
  return await sendReport(api, { mediaToken: "abc" }, report).then(
    () => "sent",
    (cause: unknown) => cause,
  );
}

let mounted: Mounted | undefined;

/** The video a mounted page shows. */
function videoOf(shown: Mounted): HTMLVideoElement {
  const video = shown.container.querySelector("video");
  if (video === null) {
    throw new Error("no video");
  }
  return video;
}

/**
 * Whether the page plays video at once, as it begins to load: its start gate is asked to play it,
 * and waits, with nothing loaded yet (useStartsWithEnoughAhead).
 */
function isPlayedAtOnce(video: HTMLVideoElement): boolean {
  video.dispatchEvent(new Event("loadstart"));
  return startGateOf(video).isWaiting();
}

/** Lets the requests a test's events started answer, and what they start in turn. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** Frames the page's videos present, as a test presents them (requestVideoFrameCallback). */
interface PresentedFrames {
  /** Presents a frame at atMs to every callback waiting for one. */
  readonly present: (atMs: number, positionS: number) => void;
  /** How many callbacks have asked for a frame so far. */
  readonly asked: () => number;
  /** Takes the videos' frame callbacks away again. */
  readonly restore: () => void;
}

/** Gives the page's videos a requestVideoFrameCallback whose frames the test presents. */
function presentFrames(): PresentedFrames {
  let waiting: { readonly handle: number; readonly callback: VideoFrameRequestCallback }[] = [];
  let asked = 0;
  let presented = 0;
  const prototype = HTMLVideoElement.prototype;
  const own = {
    request: Object.getOwnPropertyDescriptor(prototype, "requestVideoFrameCallback"),
    cancel: Object.getOwnPropertyDescriptor(prototype, "cancelVideoFrameCallback"),
  };
  Object.defineProperty(prototype, "requestVideoFrameCallback", {
    configurable: true,
    value: (callback: VideoFrameRequestCallback): number => {
      asked += 1;
      waiting.push({ handle: asked, callback });
      return asked;
    },
  });
  Object.defineProperty(prototype, "cancelVideoFrameCallback", {
    configurable: true,
    value: (handle: number): void => {
      waiting = waiting.filter((each) => each.handle !== handle);
    },
  });
  const putBack = (name: string, descriptor: PropertyDescriptor | undefined): void => {
    if (descriptor === undefined) {
      Reflect.deleteProperty(prototype, name);
    } else {
      Object.defineProperty(prototype, name, descriptor);
    }
  };
  return {
    present: (atMs, positionS) => {
      presented += 1;
      const told = waiting;
      waiting = [];
      for (const { callback } of told) {
        callback(atMs, {
          presentationTime: atMs,
          expectedDisplayTime: atMs,
          mediaTime: positionS,
          presentedFrames: presented,
          width: 1920,
          height: 1080,
        });
      }
    },
    asked: () => asked,
    restore: () => {
      putBack("requestVideoFrameCallback", own.request);
      putBack("cancelVideoFrameCallback", own.cancel);
    },
  };
}

/** Mounts the play page of the playback mediaToken names, its requests heard. */
async function mountPlaying(mediaToken: string, heard: Heard[]): Promise<Mounted> {
  const playView = createElement(PlayView, {
    fileId: 2,
    decision: directDecision({ mediaToken }),
    onDecideAgain: () => undefined,
  });
  return await mount(
    withServices(
      playView,
      servedBy(
        {
          [`POST /playback/${mediaToken}/report`]: [204, undefined],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          [`PUT /playback/${mediaToken}/wants`]: [204, null],
          [`DELETE /playback/${mediaToken}`]: [204, null],
        },
        heard,
      ),
    ),
  );
}

/** Makes the page's video read as playing on, its position where position says. */
function playingOn(video: HTMLVideoElement, position: { readonly s: number }): void {
  Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
  Object.defineProperty(video, "paused", { configurable: true, value: false });
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => position.s,
    set: () => undefined,
  });
}

/** The bodies of the reports the page sent on the playback mediaToken names. */
function reportsSent(heard: readonly Heard[], mediaToken: string): unknown[] {
  return heard
    .filter((request) => request.methodAndPath === `POST /playback/${mediaToken}/report`)
    .map((request) => request.body);
}

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("play state", () => {
  it("reports on the playback its media token names", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy({ "POST /playback/abc/report": [204, undefined] }, heard);
    await sendReport(api, { mediaToken: "abc" }, report);
    expect(heard).toEqual([{ methodAndPath: "POST /playback/abc/report", body: report }]);
  });

  it("sends the report of a leaving page with keepalive, and a body too big for it without (L1)", async () => {
    const kept: boolean[] = [];
    const { api } = testServices(undefined, "/films", (request) => {
      kept.push(request.keepalive);
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const to = { mediaToken: "abc" };
    await sendReport(api, { ...to, isLeaving: true }, report);
    await sendReport(api, { ...to, isLeaving: false }, report);
    await sendReport(api, to, report);
    const huge = { ...report, linkNotes: ["x".repeat(60_000)] };
    await sendReport(api, { ...to, isLeaving: true }, huge);
    expect(kept).toEqual([true, false, false, false]);
  });

  it("hands back the admin's stop, which the server says in a report's answer (D243 §9)", async () => {
    const { api } = servedBy({
      "POST /playback/abc/report": [
        [200, {}],
        [200, { stop: { message: "Back soon" } }],
      ],
    });
    expect(await sendReport(api, { mediaToken: "abc" }, report)).toEqual({});
    expect(await sendReport(api, { mediaToken: "abc" }, report)).toEqual({
      stop: { message: "Back soon" },
    });
  });

  it("gives up on a playback the server refuses for good, and not on a passing failure", async () => {
    const gone = await sendingFailsWith(refusal(404, "notFound"));
    expect(gone instanceof ReportRefused && gone.cause instanceof ApiProblem).toBe(true);
    const busy = await sendingFailsWith(refusal(503, "migrating"));
    expect(busy instanceof ApiProblem && !(busy instanceof ReportRefused)).toBe(true);
    // A gateway's answer while the server restarts behind it.
    const restarting = await sendingFailsWith(refusal(502, "notAnswering"));
    expect(restarting instanceof ApiProblem && !(restarting instanceof ReportRefused)).toBe(true);
    expect(await sendingFailsWith(unreachable)).toBeInstanceOf(TypeError);
  });

  it("tells the person when where they are is no longer kept", async () => {
    const heard: Heard[] = [];
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "gone" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy(
          {
            "POST /playback/gone/report": refusal(404, "notFound"),
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/gone/wants": [204, null],
            "DELETE /playback/gone": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    Object.defineProperty(video, "readyState", { value: 4 });
    await act(async () => {
      video.dispatchEvent(new Event("playing"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    // One report, refused for good, and none after; the player's word on what it wants beside it.
    const reports = heard.filter((request) => request.methodAndPath.endsWith("/report"));
    expect(reports.map((request) => request.methodAndPath)).toEqual(["POST /playback/gone/report"]);
    expect(heard.map((request) => request.methodAndPath)).toContain("PUT /playback/gone/wants");
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "Where you are is no longer being kept for next time. That is no longer here",
    );
  });

  it("opens a playback the server lost again where it was, paused as it was, and tells a second loss within a minute (the owner's test, 2026-10-18)", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        createElement(Play, { fileId: 2, start: resumes }),
        servedBy(
          {
            "POST /playback": [
              [200, directDecision({ mediaToken: "lost", resumePositionMs: 0 })],
              [200, directDecision({ mediaToken: "again", resumePositionMs: 0 })],
            ],
            "POST /playback/lost/report": refusal(404, "playbackGone"),
            "POST /playback/again/report": refusal(404, "playbackGone"),
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/lost/wants": [204, null],
            "DELETE /playback/lost": [204, null],
            "PUT /playback/again/wants": [204, null],
            "DELETE /playback/again": [204, null],
          },
          heard,
        ),
      ),
    );
    const lost = videoOf(mounted);
    expect(isPlayedAtOnce(lost)).toBe(true);
    Object.defineProperty(lost, "readyState", { value: 4 });
    Object.defineProperty(lost, "currentTime", { value: 754.5, writable: true });
    await act(async () => {
      lost.dispatchEvent(new Event("timeupdate"));
      lost.dispatchEvent(new Event("pause")); // reported at once, and refused: the server lost it
      await settle();
    });
    const causes = heard
      .filter((request) => request.methodAndPath === "POST /playback")
      .map((request) => (request.body as { readonly cause: string }).cause);
    expect(causes).toEqual(["playPage", "playbackGone"]);
    const again = videoOf(mounted);
    expect(again).not.toBe(lost);
    expect(isPlayedAtOnce(again)).toBe(false); // the person had paused it
    expect(mounted.container.querySelector('[role="alert"]')).toBe(null);
    Object.defineProperty(again, "readyState", { value: 4 });
    await act(async () => {
      again.dispatchEvent(new Event("loadedmetadata"));
      await settle();
    });
    expect(again.currentTime).toBe(754.5); // where the lost one was
    await act(async () => {
      again.dispatchEvent(new Event("playing"));
      await settle();
    });
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "Reload the page to carry on from where you were",
    );
  });

  it("holds the lost video on screen while the server comes back, and opens the new one where it has got to", async () => {
    // The page's reopening line, not the overlay's volume, drawn over the film too (D418 §1).
    const reopening = "output:not(.player-overlay-volume, .stepper__caption)";
    const heard: Heard[] = [];
    // The server still starting until the test has seen the line and the lost video played on: a
    // reopen answered after one fixed wait could open the new video before a busy machine's first
    // look for the line, which then waited for a line gone (make check beside Go's tests,
    // 2026-11-24).
    let playbacksAsked = 0;
    let isServerBack = false;
    const playback = (): Answer => {
      playbacksAsked += 1;
      if (playbacksAsked === 1) {
        return [200, directDecision({ mediaToken: "lost" })];
      }
      return isServerBack
        ? [200, directDecision({ mediaToken: "again" })]
        : refusal(502, "notAnswering");
    };
    mounted = await mount(
      withServices(
        createElement(Play, { fileId: 2, start: resumes }),
        servedBy(
          {
            "POST /playback": playback,
            "POST /playback/lost/report": refusal(404, "playbackGone"),
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/lost/wants": [204, null],
            "DELETE /playback/lost": [204, null],
            "DELETE /playback/again": [204, null],
          },
          heard,
        ),
      ),
    );
    const lost = videoOf(mounted);
    Object.defineProperty(lost, "readyState", { value: 4 });
    Object.defineProperty(lost, "currentTime", { value: 600, writable: true });
    await act(async () => {
      lost.dispatchEvent(new Event("timeupdate"));
      lost.dispatchEvent(new Event("playing")); // reported, and refused: the server lost it
      await settle();
    });
    // The report's refusal and the reopening it starts take more than settle's few turns on a busy
    // machine (a make check beside three agents' test runs, 2026-11-23): wait for the line itself.
    // Each note the page says, the newest first: the lost video, whose time the test moves only
    // once, says it is getting ready over the line within half a second, first of the notes.
    const notes = (): string[] =>
      [...(mounted?.container.querySelectorAll(reopening) ?? [])].map((each) => each.textContent);
    await settleUntil(() => notes().some((each) => each.includes("Reopening where you were")));
    expect(videoOf(mounted)).toBe(lost);
    expect(notes()).toContainEqual(expect.stringContaining("Reopening where you were"));
    lost.currentTime = 612; // it plays on from what it holds
    await act(async () => {
      lost.dispatchEvent(new Event("timeupdate"));
      await settle();
    });
    isServerBack = true;
    await settleUntil(() => mounted !== undefined && videoOf(mounted) !== lost);
    const again = videoOf(mounted);
    expect(again).not.toBe(lost);
    expect(isPlayedAtOnce(again)).toBe(true);
    expect(mounted.container.querySelector(reopening)).toBe(null);
    Object.defineProperty(again, "readyState", { value: 4 });
    await act(async () => {
      again.dispatchEvent(new Event("loadedmetadata"));
      await settle();
    });
    expect(again.currentTime).toBe(612);
  });

  it("reports at once when the player fails, so a playback lost before it played is learned of", async () => {
    const heard: Heard[] = [];
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "failed" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy(
          {
            "POST /playback/failed/report": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "GET /files/2/availability": [200, {}],
            "DELETE /playback/failed": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = videoOf(mounted);
    await act(async () => {
      video.dispatchEvent(new Event("error"));
      await settle();
    });
    expect(heard.map((request) => request.methodAndPath)).toContain("POST /playback/failed/report");
  });

  it("moves to the lower quality a report's answer offers, and says which (D247 §2)", async () => {
    const offer = {
      url: "/api/v1/bytes/media/chunks/slow/master.m3u8",
      startAtBps: 1_992_000,
      qualityKbps: 1200,
      height: 480,
      isBelowTheLowest: false,
      soundCarriedGainDb: 0,
      isReady: true,
      filmPictureKbps: 2_400,
      linkSharePercent: 70,
      steadiness: 0,
    };
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "slow" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy({
          "POST /playback/slow/report": [200, { lowerQuality: offer }],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "GET /files/2/availability": [200, {}],
          "PUT /playback/slow/wants": [204, null],
          "DELETE /playback/slow": [204, null],
        }),
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    Object.defineProperty(video, "readyState", { value: 4 });
    await act(async () => {
      video.dispatchEvent(new Event("playing"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(mounted.container.textContent).toContain(
      "Your connection could not keep up, so this moves to a lower quality: 480p, 1.2 Mb/s.",
    );
    expect(mounted.container.textContent).not.toContain("Playing the original file");
  });

  it("tells, at the first playing, how long the playback took to start from asking how to play", async () => {
    const heard: Heard[] = [];
    const askedMs = performance.now() - 3000;
    noteDecisionTimes("timed", { askedMs, decidedMs: askedMs + 200 });
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "timed" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy(
          {
            "POST /playback/timed/report": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/timed/wants": [204, null],
            "DELETE /playback/timed": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    Object.defineProperty(video, "readyState", { value: 4 });
    await act(async () => {
      video.dispatchEvent(new Event("loadeddata"));
      video.dispatchEvent(new Event("playing"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const sent = heard.find((request) => request.methodAndPath === "POST /playback/timed/report");
    expect(sent?.body).toMatchObject({ startup: { decidedAfterMs: 200 } });
    // How its sound reaches the speakers: a film played as it is, not through Web Audio, nothing
    // buffered by hls.js (2026-10-24).
    expect(sent?.body).toMatchObject({ startup: { sound: {} } });
    const { startup } = sent?.body as {
      startup: { firstDataAfterMs: number; playingAfterMs: number };
    };
    expect(startup.firstDataAfterMs).toBeGreaterThanOrEqual(3000);
    expect(startup.playingAfterMs).toBeGreaterThanOrEqual(startup.firstDataAfterMs);
  });

  it("tells, with each report, the steadiness level its chunked player stands at (D352 Q2)", async () => {
    const heard: Heard[] = [];
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "steady" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy(
          {
            "POST /playback/steady/report": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/steady/wants": [204, null],
            "DELETE /playback/steady": [204, null],
          },
          heard,
        ),
      ),
    );
    steadinessNoter(videoOf(mounted))(2);
    await act(async () => {
      videoOf(mounted!).dispatchEvent(new Event("playing"));
      await settle();
    });
    const sent = heard.find((request) => request.methodAndPath === "POST /playback/steady/report");
    expect(sent?.body).toMatchObject({ steadiness: 2 });
  });

  it("tells, with its start, what the film page's preload did before it (the owner's test, 2026-10-18)", async () => {
    const heard: Heard[] = [];
    const askedMs = performance.now() - 1000;
    noteDecisionTimes("preloaded", {
      askedMs,
      decidedMs: askedMs + 10,
      preloadSteps: "level 4; error bufferAppendNoProgress; level 0",
    });
    const playView = createElement(PlayView, {
      fileId: 2,
      decision: directDecision({ mediaToken: "preloaded" }),
      onDecideAgain: () => undefined,
    });
    mounted = await mount(
      withServices(
        playView,
        servedBy(
          {
            "POST /playback/preloaded/report": [204, undefined],
            "GET /files/2/waits": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "PUT /playback/preloaded/wants": [204, null],
            "DELETE /playback/preloaded": [204, null],
          },
          heard,
        ),
      ),
    );
    const video = videoOf(mounted);
    Object.defineProperty(video, "readyState", { value: 4 });
    await act(async () => {
      video.dispatchEvent(new Event("playing"));
      await settle();
    });
    const sent = heard.find(
      (request) => request.methodAndPath === "POST /playback/preloaded/report",
    );
    expect(sent?.body).toMatchObject({
      startup: { preloadSteps: "level 4; error bufferAppendNoProgress; level 0" },
    });
  });

  it("tells, with its start, the device's memory and processors and that its picture is watched for freezes", async () => {
    const frames = presentFrames();
    Object.defineProperty(navigator, "deviceMemory", { configurable: true, value: 1 });
    Object.defineProperty(navigator, "hardwareConcurrency", { configurable: true, value: 4 });
    try {
      const heard: Heard[] = [];
      const askedMs = performance.now() - 1000;
      noteDecisionTimes("device", { askedMs, decidedMs: askedMs + 10 });
      mounted = await mountPlaying("device", heard);
      const video = videoOf(mounted);
      Object.defineProperty(video, "readyState", { value: 4 });
      await act(async () => {
        video.dispatchEvent(new Event("playing"));
        await settle();
      });
      expect(reportsSent(heard, "device")).toContainEqual(
        expect.objectContaining({
          startup: expect.objectContaining({
            deviceMemoryGb: 1,
            hardwareConcurrency: 4,
            isPictureWatched: true,
          }) as unknown,
        }),
      );
    } finally {
      Reflect.deleteProperty(navigator, "deviceMemory");
      Reflect.deleteProperty(navigator, "hardwareConcurrency");
      frames.restore();
    }
  });

  it("sends a freeze of the playing picture with its next report, and watches for none once torn down", async () => {
    const frames = presentFrames();
    try {
      const heard: Heard[] = [];
      mounted = await mountPlaying("frozen", heard);
      const video = videoOf(mounted);
      const position = { s: 60 };
      playingOn(video, position);
      await act(async () => {
        frames.present(60_000, 60);
        // The next frame 400 ms on, one frame later, the clock 0.39 s on.
        position.s = 60.39;
        frames.present(60_400, 60.39);
        video.dispatchEvent(new Event("playing"));
        await settle();
      });
      expect(reportsSent(heard, "frozen")).toContainEqual(
        expect.objectContaining({
          pictureFreezes: [
            expect.objectContaining({ positionMs: 60_000, stoodStillMs: 400, clockRanMs: 390 }),
          ],
        }),
      );
      mounted.unmount();
      mounted = undefined;
      const askedBefore = frames.asked();
      frames.present(61_000, 61);
      expect(frames.asked()).toBe(askedBefore);
    } finally {
      frames.restore();
    }
  });
});

describe("a quality the player cannot play here (D266)", () => {
  it("is reported at once, with where the video stood, and not once the reporting stops", () => {
    const video = new EventTarget();
    const recorded: [unknown, number][] = [];
    const stop = tellUnplayable(video, {
      recordUnplayable: (unplayable, positionMs) => recorded.push([unplayable, positionMs]),
    });
    const found = { qualityKbps: 36_208, positionMs: 420_500 };
    video.dispatchEvent(new CustomEvent(playerFoundUnplayableEvent, { detail: found }));
    stop();
    video.dispatchEvent(new CustomEvent(playerFoundUnplayableEvent, { detail: found }));
    expect(recorded).toEqual([[found, 420_500]]);
  });

  it("tells the page where the video stood when the film's own picture is given up, and only then (D323 §2)", () => {
    const video = document.createElement("video");
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    const at = (detail: object): void => {
      video.dispatchEvent(new CustomEvent(playerFoundUnplayableEvent, { detail }));
    };
    at({ qualityKbps: 2000, positionMs: 100_000, isFilmsOwnPicture: false });
    at({ qualityKbps: 3096, positionMs: 420_500, isPaused: false, isFilmsOwnPicture: true });
    stop();
    at({ qualityKbps: 3096, positionMs: 500_000, isFilmsOwnPicture: true });
    expect(told).toEqual([{ positionMs: 420_500, isPaused: false }]);
  });

  it("asks the page to start again where the video stood, saying the own sound was given up, when its player is refused it (D533 §2)", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at, cause) => told.push([at, cause]));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 3096, positionMs: 20_000, isFilmsOwnPicture: true },
      }),
    );
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(
      new CustomEvent(playerOwnSoundGivenUpEvent, { detail: { positionMs: 35_200 } }),
    );
    stop();
    video.dispatchEvent(
      new CustomEvent(playerOwnSoundGivenUpEvent, { detail: { positionMs: 40_000 } }),
    );
    expect(told).toEqual([
      [{ positionMs: 20_000, isPaused: false }, "ownPictureGivenUp"],
      [{ positionMs: 35_200, isPaused: true }, "ownSoundGivenUp"],
    ]);
  });

  it("opens the twin playing when the own picture is given up before its first frame, which reads as paused (the owner's test, 2026-11-03)", () => {
    const video = document.createElement("video");
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: {
          qualityKbps: 9412,
          positionMs: 0,
          readyState: 1,
          isPaused: true,
          isFilmsOwnPicture: true,
        },
      }),
    );
    stop();
    expect(told).toEqual([{ positionMs: 0, isPaused: false }]);
  });

  it("opens the twin paused when the person paused the own picture before it was given up", () => {
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", { value: 4 });
    const told: unknown[] = [];
    const stop = whenCopyGivenUp(video, (at) => told.push(at));
    video.dispatchEvent(new Event("pause"));
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 9412, positionMs: 61_000, isPaused: true, isFilmsOwnPicture: true },
      }),
    );
    stop();
    expect(told).toEqual([{ positionMs: 61_000, isPaused: true }]);
  });

  it("keeps the decision times of the newest playbacks alone, as warm-ups never played go (the M4 closing audit)", () => {
    for (let index = 0; index <= decisionTimesKept; index++) {
      noteDecisionTimes(`kept-${String(index)}`, { askedMs: index, decidedMs: index + 1 });
    }
    expect(decisionTimesOf("kept-0")).toBeUndefined();
    expect(decisionTimesOf(`kept-${String(decisionTimesKept)}`)).toEqual({
      askedMs: decisionTimesKept,
      decidedMs: decisionTimesKept + 1,
    });
  });
});
