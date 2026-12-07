// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { openPlaybackSession, type ChunkedPlayback, type PlaybackSession } from "@orpheum/player";
import { apiPrefix, createApi } from "@orpheum/sdk";
import { afterEach, describe, expect, it } from "vitest";

import { castRules, receiverFormats } from "./device.ts";

/**
 * What a Chromecast's regular cast does with the core's answers to its play reports today, pinned
 * before playback is assembled once (playback-assembled-once.md phase 0): each difference from the
 * Play page that plan's §1.2 names is an expectation here, so a later phase changes it on purpose.
 */

/**
 * A request the receiver sent: its path under the API, a report's number, and a playback's cause.
 * Its first playback's ask and what it says it wants of the chunks are not among them: before the
 * receiver's reports were its playback session's, they were sent from one already decided, and its
 * interest is pinned by its own tests.
 */
interface Sent {
  readonly methodAndPath: string;
  readonly reportSeq: number | undefined;
  readonly cause?: string | undefined;
}

/** A playback the core decided, mediaToken naming it. */
function decision(mediaToken: string): Response {
  return Response.json({
    url: "https://core.example/media/7.m3u8",
    resumePositionMs: 0,
    mediaToken,
    delivery: "direct",
    preferences: {},
    playbackId: 31,
  });
}

/** What a request's JSON body says of key, where it says it. */
function bodySays(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null ? Reflect.get(body, key) : undefined;
}

/** A refusal in the core's shape, with status. */
function refusal(status: number, error: Record<string, unknown>): () => Response {
  return () => Response.json({ error: { message: "a note for developers", ...error } }, { status });
}

/** A report's answer, taken. */
function taken(body: Record<string, unknown> = {}): () => Response {
  return () => Response.json(body);
}

/** A video holding its film's media at one minute, playing, whose pauses the test counts. */
function playingVideo(): { readonly video: HTMLVideoElement; readonly pauses: () => number } {
  const video = document.createElement("video");
  let pauses = 0;
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "paused", { value: false });
  Object.defineProperty(video, "currentTime", { get: () => 60, set: () => undefined });
  Object.defineProperty(video, "pause", {
    value: () => {
      pauses += 1;
    },
  });
  document.body.append(video);
  return { video, pauses: () => pauses };
}

/**
 * Plays file 7 on a playing video in the receiver's playback session, by its cast's rules, decided
 * as the playback "media-7" (and "media-7-again" each time asked again), the core answering each
 * report with the next of answers (the last repeated, then taken); what was sent, the video, the
 * session, and its end.
 */
function reportingAnswered(answers: readonly (() => Response)[]): {
  readonly sent: Sent[];
  readonly video: HTMLVideoElement;
  readonly pauses: () => number;
  readonly session: PlaybackSession;
  readonly stop: () => void;
} {
  const sent: Sent[] = [];
  let reports = 0;
  let asks = 0;
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const path = new URL(request.url).pathname.slice(apiPrefix.length);
      const text = await request.text();
      const body: unknown = text === "" ? undefined : JSON.parse(text);
      const methodAndPath = `${request.method} ${path}`;
      if (methodAndPath === "POST /playback") {
        asks += 1;
        if (asks === 1) {
          return decision("media-7");
        }
      }
      if (!path.endsWith("/wants")) {
        const seq = bodySays(body, "reportSeq");
        const cause = bodySays(body, "cause");
        sent.push({
          methodAndPath,
          reportSeq: typeof seq === "number" ? seq : undefined,
          ...(typeof cause === "string" ? { cause } : {}),
        });
      }
      if (methodAndPath === "POST /playback") {
        return decision("media-7-again");
      }
      if (!path.endsWith("/report")) {
        return new Response(null, { status: 204 });
      }
      const answer = answers[Math.min(reports, answers.length - 1)] ?? taken();
      reports += 1;
      return answer();
    },
  });
  const { video, pauses } = playingVideo();
  const session = openPlaybackSession({
    api,
    video,
    ask: { kind: "own", fileId: 7, cause: "playPage" },
    formats: receiverFormats(),
    media: {},
    rules: castRules,
    nowMs: () => 0,
    startAtMs: () => 60_000,
    startsFilm: () =>
      ({ destroy: () => undefined, estimateKbps: () => undefined }) as unknown as ChunkedPlayback,
    waitMs: () => Promise.resolve(),
  });
  return {
    sent,
    video,
    pauses,
    session,
    stop: () => {
      session.end("left");
    },
  };
}

/** The reports among what was sent, by their numbers. */
function reportNumbers(sent: readonly Sent[]): (number | undefined)[] {
  return sent
    .filter((each) => each.methodAndPath === "POST /playback/media-7/report")
    .map((each) => each.reportSeq);
}

/** The film starts on the video, once its session plays it: its start reported at once. */
async function playingOn(reporting: ReturnType<typeof reportingAnswered>): Promise<void> {
  await expect.poll(() => reporting.session.state.phase).toBe("playing");
  reporting.video.dispatchEvent(new Event("playing"));
}

/** The film starts on the video, then is sought, each reported at once; waits for count reports. */
async function startedAndSought(
  reporting: ReturnType<typeof reportingAnswered>,
  count: number,
): Promise<void> {
  await playingOn(reporting);
  await expect.poll(() => reportNumbers(reporting.sent).length).toBeGreaterThan(0);
  reporting.video.dispatchEvent(new Event("seeking"));
  await expect.poll(() => reportNumbers(reporting.sent)).toHaveLength(count);
}

/** Lets what the last answer started settle. */
async function settled(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("a Chromecast's regular cast answered by the core, today (playback-assembled-once.md phase 0)", () => {
  it("stops reporting at the admin's stop, its session stopped with his message for its view to act on (§4 B1)", async () => {
    const reporting = reportingAnswered([taken({ stop: { message: "Back soon" } }), taken()]);
    await playingOn(reporting);
    await expect.poll(() => reportNumbers(reporting.sent)).toEqual([1]);
    reporting.video.dispatchEvent(new Event("seeking"));
    await settled();
    expect(reportNumbers(reporting.sent)).toEqual([1]);
    expect(reporting.session.state).toEqual({ phase: "stopped", message: "Back soon" });
    // The session pauses nothing itself: the receiver, its view, does (device-answers.test.ts).
    expect(reporting.pauses()).toBe(0);
    reporting.stop();
  });

  it("moves nowhere on a lower quality offered, the core offering none on the ladder (§1.2 item 1)", async () => {
    const offer = { quality: "ladder", startTier: 1 };
    const reporting = reportingAnswered([taken({ lowerQuality: offer }), taken()]);
    await startedAndSought(reporting, 2);
    await settled();
    // Nothing asked for: only the two reports went.
    expect(reporting.sent.map((each) => each.methodAndPath)).toEqual([
      "POST /playback/media-7/report",
      "POST /playback/media-7/report",
    ]);
    reporting.stop();
  });

  it("asks again for a playback the server lost, where it plays, and reports on the new one from 1 (§4 B5)", async () => {
    const reporting = reportingAnswered([refusal(404, { code: "playbackGone" }), taken()]);
    await playingOn(reporting);
    await expect.poll(() => reportNumbers(reporting.sent)).toEqual([1]);
    await expect
      .poll(() => reporting.sent.filter((each) => each.methodAndPath === "POST /playback"))
      .toEqual([{ methodAndPath: "POST /playback", reportSeq: undefined, cause: "playbackGone" }]);
    await playingOn(reporting);
    reporting.video.dispatchEvent(new Event("seeking"));
    await expect
      .poll(() =>
        reporting.sent
          .filter((each) => each.methodAndPath === "POST /playback/media-7-again/report")
          .map((each) => each.reportSeq),
      )
      .toContain(1);
    // The lost playback is reported on no more.
    expect(reportNumbers(reporting.sent)).toEqual([1]);
    reporting.stop();
  });

  it("sends a report the server refused while updating again, under its own number", async () => {
    const reporting = reportingAnswered([refusal(503, { code: "migrating" }), taken()]);
    await startedAndSought(reporting, 3);
    expect(reportNumbers(reporting.sent)).toEqual([1, 1, 2]);
    reporting.stop();
  });

  it("reports on through its film's machine away, as the Play page does (§1.2 item 11: the refusal is a 503)", async () => {
    const away = { code: "mediaUnreachable", detail: { reason: "nodeAway", nodeName: "nas" } };
    const reporting = reportingAnswered([refusal(503, away), taken()]);
    await startedAndSought(reporting, 3);
    expect(reportNumbers(reporting.sent)).toEqual([1, 1, 2]);
    reporting.stop();
  });

  it("numbers each reporting's reports from 1, a second one of the same playback too (§1.2 item 10)", async () => {
    const first = reportingAnswered([taken()]);
    await playingOn(first);
    await expect.poll(() => reportNumbers(first.sent)).toEqual([1]);
    first.stop();
    const second = reportingAnswered([taken()]);
    await playingOn(second);
    await expect.poll(() => reportNumbers(second.sent)).toEqual([1]);
    second.stop();
  });
});

describe("a Chromecast's regular cast judged by the Play page's rule (playback-assembled-once.md phase 1)", () => {
  it("gives up on an answer that is neither the core's nor a gateway's, as the Play page does", async () => {
    // A 500 whose body is no refusal of the core's: before, the receiver judged by the status alone
    // and sent each report again for good; the SDK's one rule (mayPass) refuses it for good.
    const reporting = reportingAnswered([() => new Response("<html>", { status: 500 })]);
    await playingOn(reporting);
    await expect.poll(() => reportNumbers(reporting.sent)).toEqual([1]);
    reporting.video.dispatchEvent(new Event("seeking"));
    await settled();
    expect(reportNumbers(reporting.sent)).toEqual([1]);
    reporting.stop();
  });

  it("gives up on a refusal of the core's no wait changes, though its status is a 5xx", async () => {
    const missing = {
      code: "mediaUnreachable",
      detail: { reason: "rootMissing", nodeName: "nas" },
    };
    const reporting = reportingAnswered([refusal(503, missing)]);
    await playingOn(reporting);
    await expect.poll(() => reportNumbers(reporting.sent)).toEqual([1]);
    reporting.video.dispatchEvent(new Event("seeking"));
    await settled();
    expect(reportNumbers(reporting.sent)).toEqual([1]);
    reporting.stop();
  });
});
