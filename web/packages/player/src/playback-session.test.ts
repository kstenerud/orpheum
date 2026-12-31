// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { apiPrefix, createApi } from "@orpheum/sdk/client";
import { requestPlayback, type PlaybackDecision } from "@orpheum/sdk/playback-request";
import { NextWarmUp } from "@orpheum/sdk/warm-up";
import { afterEach, describe, expect, it } from "vitest";

import type { ChunkedPlayback } from "./chunked.ts";
import { playerFoundUnplayableEvent } from "./unplayable.ts";
import type { PlaybackAsk } from "./playback-ask.ts";
import type { PlaybackRules, PlaybackSessionOptions } from "./playback-session-parts.ts";
import { openPlaybackSession, type PlaybackSession } from "./playback-session.ts";

/** A request the session sent: method and path under the API, and what its body or query said. */
interface Asked {
  readonly what: string;
  readonly body: Record<string, unknown>;
  readonly authorization: string | null;
}

const noneOfTheAnswers: PlaybackRules = {
  shouldReopenWhenGone: false,
  shouldSendInterest: false,
  shouldLetGoAtEnd: true,
  shouldReopenWhenCopyGivenUp: false,
  shouldReportUntilItsVideoGoes: false,
  shouldSeekToTheStart: false,
};

/** A video holding its film's media at one minute, playing. */
function playingVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 4 });
  Object.defineProperty(video, "paused", { value: false });
  Object.defineProperty(video, "currentTime", { get: () => 60, set: () => undefined });
  document.body.append(video);
  return video;
}

/**
 * A session on file 7 as ask asks it, by rules, the core deciding each ask as media-<n>, n counting
 * them, on its ladder unless isOffItsLadder, and answering each report with report's answer, playing
 * each in its own player in video (a playing one where none is given), unless isPlayedByItsView, its
 * view then attaching its own; what was asked, each start, and the session.
 */
function sessionOf(
  ask: PlaybackAsk,
  options: {
    readonly rules?: PlaybackRules;
    readonly report?: () => Response | Promise<Response>;
    readonly more?: Partial<PlaybackSessionOptions>;
    readonly isOffItsLadder?: boolean;
    readonly video?: HTMLVideoElement;
    readonly isPlayedByItsView?: boolean;
  } = {},
): { readonly asked: Asked[]; readonly started: string[]; readonly session: PlaybackSession } {
  const asked: Asked[] = [];
  const started: string[] = [];
  let decisions = 0;
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: async (request) => {
      const url = new URL(request.url);
      const text = await request.text();
      const parsed: unknown = text === "" ? {} : JSON.parse(text);
      const body = typeof parsed === "object" && parsed !== null ? { ...parsed } : {};
      const reason = url.searchParams.get("reason");
      asked.push({
        what: `${request.method} ${url.pathname.slice(apiPrefix.length)}${reason === null ? "" : ` ${reason}`}`,
        body,
        authorization: request.headers.get("authorization"),
      });
      if (url.pathname.endsWith("/playback")) {
        decisions += 1;
        const url = `/media/7-${String(decisions)}.m3u8`;
        return Response.json({
          url,
          resumePositionMs: 5000,
          mediaToken: `media-${String(decisions)}`,
          ...(options.isOffItsLadder === true
            ? { delivery: "direct" }
            : { delivery: "converted", onLadder: { url, startBitRateKbps: 0 } }),
          preferences: { soundRangeMode: "full" },
          playbackId: decisions,
        });
      }
      if (url.pathname.endsWith("/report")) {
        return await (options.report ?? (() => Response.json({})))();
      }
      return new Response(null, { status: 204 });
    },
  });
  const session = openPlaybackSession({
    api,
    ask,
    formats: { audioCodecs: [], containers: [], subtitleFormats: [], videoCodecs: [] },
    media: {},
    rules: options.rules ?? noneOfTheAnswers,
    nowMs: () => 0,
    // As its page starts it: a guest's where the core says; a cast's receiver's own ask again where
    // it was asked from, else where the core says.
    startPositionMs: (decision, asked) =>
      ask.kind === "group"
        ? decision.resumePositionMs
        : (asked.again?.positionMs ?? decision.resumePositionMs),
    startsFilm: (_video, url, player) => {
      started.push(`${new URL(url).pathname} at ${String(player.startPositionSeconds)} s`);
      return {
        destroy: () => undefined,
        estimateKbps: () => undefined,
      } as unknown as ChunkedPlayback;
    },
    waitMs: () => Promise.resolve(),
    ...options.more,
  });
  if (options.isPlayedByItsView !== true) {
    session.attach(options.video ?? playingVideo());
  }
  return { asked, started, session };
}

const own: PlaybackAsk = { kind: "own", fileId: 7, itemId: 70, cause: "playPage" };

/** The causes of the own asks, in order. */
function ownCauses(asked: readonly Asked[]): unknown[] {
  return asked.filter((each) => each.what === "POST /playback").map((each) => each.body["cause"]);
}

/** A page's own asking of file 7, the core deciding its nth ask at page-<n>, starting at 9 s. */
function pageAsking(): () => Promise<PlaybackDecision> {
  let n = 0;
  const api = createApi({
    origin: "https://core.example",
    getToken: () => "token",
    fetch: () => {
      n += 1;
      const url = `/media/page-${String(n)}.m3u8`;
      return Promise.resolve(
        Response.json({
          url,
          resumePositionMs: 9000,
          mediaToken: `page-${String(n)}`,
          delivery: "converted",
          onLadder: { url, startBitRateKbps: 0 },
          preferences: { soundRangeMode: "full" },
          playbackId: n,
        }),
      );
    },
  });
  const formats = { audioCodecs: [], containers: [], subtitleFormats: [], videoCodecs: [] };
  return () => requestPlayback(api, { fileId: 7, playableFormats: formats, cause: "playPage" });
}

/** What was asked, by method, path and reason. */
function whats(asked: readonly Asked[]): string[] {
  return asked.map((each) => each.what);
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("a playback session (playback-assembled-once.md §2)", () => {
  it("asks for a person's own playback, then plays it from where the view says", async () => {
    const { asked, started, session } = sessionOf(own);
    expect(session.state.phase).toBe("asking");
    await expect(session.started).resolves.toBe(5000);
    expect(session.state.phase).toBe("playing");
    expect(started).toEqual(["/media/7-1.m3u8 at 5 s"]);
    expect(asked[0]).toMatchObject({
      what: "POST /playback",
      body: { fileId: 7, itemId: 70, cause: "playPage" },
    });
  });

  it("asks for a session's film by the membership, and reports by it", async () => {
    const { asked, session } = sessionOf({
      kind: "group",
      credential: "member-1",
      soundRangeMode: "night",
    });
    await session.started;
    session.reportNow();
    await expect.poll(() => whats(asked)).toContain("POST /playback/media-1/report");
    expect(asked[0]).toMatchObject({
      what: "POST /together/playback",
      body: { soundRangeMode: "night" },
      authorization: "Bearer member-1",
    });
    expect(asked.find((each) => each.what.endsWith("/report"))?.authorization).toBe(
      "Bearer member-1",
    );
  });

  it("lets go of its playback at its end, for the reason given", async () => {
    const { asked, session } = sessionOf(own);
    await session.started;
    session.end("left");
    expect(session.state.phase).toBe("ended");
    await expect.poll(() => whats(asked)).toContain("DELETE /playback/media-1 left");
  });

  it("lets go of a playback decided after its end", async () => {
    const { asked, session } = sessionOf(own);
    session.end("replaced");
    await expect(session.started).resolves.toBeUndefined();
    await expect.poll(() => whats(asked)).toContain("DELETE /playback/media-1 replaced");
  });

  it("numbers its reports from 1 for each playback it plays", async () => {
    const { asked, session } = sessionOf({ kind: "group", credential: "member-1" });
    await session.started;
    session.reportNow();
    session.chooseSound({ kind: "soundRangeMode", mode: "night" });
    await expect.poll(() => session.state.phase).toBe("playing");
    session.reportNow();
    await expect
      .poll(() =>
        asked.filter((each) => each.what.endsWith("/report")).map((each) => each.body["reportSeq"]),
      )
      .toEqual([1, 1]);
  });

  it("asks again where it plays for a dynamic range chosen, letting go of the one it played", async () => {
    const { asked, started, session } = sessionOf(own);
    await session.started;
    session.chooseSound({ kind: "soundRangeMode", mode: "night" });
    await expect.poll(() => started).toHaveLength(2);
    expect(started[1]).toBe("/media/7-2.m3u8 at 60 s");
    expect(whats(asked)).toContain("DELETE /playback/media-1 replaced");
    expect(
      asked.filter((each) => each.what === "POST /playback").map((each) => each.body["cause"]),
    ).toEqual(["playPage", "soundRangeModeChosen"]);
  });

  it("opens its own film again where its own picture was given up, at the twin, where its rules say so (D323 §2)", async () => {
    const video = playingVideo();
    const rules = { ...noneOfTheAnswers, shouldReopenWhenCopyGivenUp: true };
    const { asked, started, session } = sessionOf(own, { rules, video });
    await session.started;
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 3096, positionMs: 420_500, isFilmsOwnPicture: true },
      }),
    );
    await expect.poll(() => started).toHaveLength(2);
    expect(started[1]).toBe("/media/7-2.m3u8 at 420.5 s");
    expect(ownCauses(asked)).toEqual(["playPage", "ownPictureGivenUp"]);
    expect(whats(asked)).toContain("DELETE /playback/media-1 replaced");
  });

  it("leaves a copy given up to its view where its rules do not open it again", async () => {
    const video = playingVideo();
    const { asked, session } = sessionOf(own, { video });
    await session.started;
    video.dispatchEvent(
      new CustomEvent(playerFoundUnplayableEvent, {
        detail: { qualityKbps: 3096, positionMs: 420_500, isFilmsOwnPicture: true },
      }),
    );
    // Asked again for another cause, as a mark the given up copy would have been asked before.
    session.mediaBack({ positionMs: 30_000, isPaused: false }, "mediaBack");
    await expect.poll(() => ownCauses(asked)).toHaveLength(2);
    expect(ownCauses(asked)).toEqual(["playPage", "mediaBack"]);
  });

  it("opens its film again where its media is back, saying so (D528)", async () => {
    const { asked, started, session } = sessionOf(own);
    await session.started;
    session.mediaBack({ positionMs: 30_000, isPaused: false }, "mediaBack");
    await expect.poll(() => started).toHaveLength(2);
    expect(started[1]).toBe("/media/7-2.m3u8 at 30 s");
    expect(ownCauses(asked)).toEqual(["playPage", "mediaBack"]);
  });

  it("asks by its page's asking where the page gives one, telling it whether it opens one again", async () => {
    const seen: string[] = [];
    const pageAsks = pageAsking();
    const { started, session } = sessionOf(own, {
      more: {
        asks: (asked) => {
          seen.push(`${asked.again?.cause ?? "first"} ${String(asked.isReopen)}`);
          return pageAsks();
        },
      },
    });
    await session.started;
    session.mediaBack({ positionMs: 30_000, isPaused: false }, "mediaBack");
    await expect.poll(() => started).toHaveLength(2);
    expect(seen).toEqual(["first false", "mediaBack true"]);
    expect(started).toEqual(["/media/page-1.m3u8 at 9 s", "/media/page-2.m3u8 at 30 s"]);
  });

  it("asks nothing for the range it already plays at", async () => {
    const { asked, session } = sessionOf(own);
    await session.started;
    session.chooseSound({ kind: "soundRangeMode", mode: "full" });
    expect(whats(asked)).toEqual(["POST /playback"]);
  });

  it("warms the next episode, which a later session of it plays on", async () => {
    const warmUps = new NextWarmUp<Parameters<PlaybackSessionOptions["startPositionMs"]>[0]>({
      leave: () => undefined,
      nowMs: () => 0,
    });
    const first = sessionOf(own, { more: { warmUps } });
    await first.session.started;
    first.session.warmNext({ fileId: 8, itemId: 80 });
    await expect.poll(() => whats(first.asked)).toEqual(["POST /playback", "POST /playback"]);
    expect(first.asked[1]?.body).toMatchObject({ fileId: 8, itemId: 80, cause: "upNext" });
    const next = sessionOf(
      { kind: "own", fileId: 8, itemId: 80, cause: "playPage" },
      { more: { warmUps } },
    );
    await next.session.started;
    // Decided already: the next session asks nothing.
    expect(whats(next.asked)).toEqual([]);
  });

  it("tells the view it could not start where the core refused the ask", async () => {
    const { session } = sessionOf(own, {
      more: {
        api: createApi({
          origin: "https://core.example",
          getToken: () => "token",
          fetch: () =>
            Promise.resolve(Response.json({ error: { code: "notFound" } }, { status: 404 })),
        }),
      },
    });
    await expect(session.started).resolves.toBeUndefined();
    expect(session.state.phase).toBe("notStarted");
  });
});

/** The bodies of the asks for a session's film, in order. */
function groupAsks(asked: readonly Asked[]): Record<string, unknown>[] {
  return asked.filter((each) => each.what === "POST /together/playback").map((each) => each.body);
}

describe("a playback session of a page that attaches its own player (playback-assembled-once.md phase 3b)", () => {
  it("starts no player of its own, and reads the view's", async () => {
    let isRead = false;
    const { started, session } = sessionOf(
      { kind: "group", credential: "member-1" },
      { isPlayedByItsView: true },
    );
    await expect(session.started).resolves.toBe(5000);
    session.attach(playingVideo(), {
      mediaToken: "media-1",
      player: {
        readLinkKbps: () => undefined,
        hasFailed: () => {
          isRead = true;
          return true;
        },
      },
    });
    expect(started).toEqual([]);
    expect(session.state).toMatchObject({ phase: "playing", playback: undefined });
    session.reportNow();
    expect(isRead).toBe(false); // read only as a stall would be reported
  });

  it("answers the view's release once the video's last report is answered, where it was left being at the core (D763)", async () => {
    let reports = 0;
    let answerTheLast: () => void = () => undefined;
    const { asked, session } = sessionOf(own, {
      isPlayedByItsView: true,
      report: async () => {
        reports += 1;
        if (reports > 1) {
          await new Promise<void>((resolve) => {
            answerTheLast = resolve;
          });
        }
        return Response.json({});
      },
    });
    await session.started;
    const video = playingVideo();
    const attached = session.attach(video, {
      mediaToken: "media-1",
      player: { readLinkKbps: () => undefined, hasFailed: () => false },
    });
    video.dispatchEvent(new Event("playing")); // its start is reported at once
    await expect.poll(() => reports).toBe(1);
    let isReleased = false;
    void attached.release().then(() => {
      isReleased = true;
    });
    await expect.poll(() => reports).toBe(2); // where it was left
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(isReleased).toBe(false);
    answerTheLast();
    await expect.poll(() => isReleased).toBe(true);
    expect(whats(asked).filter((what) => what.endsWith("/report"))).toHaveLength(2);
  });

  it("asks a session's film again for a range chosen, starting where the view says", async () => {
    const { asked, started, session } = sessionOf({ kind: "group", credential: "member-1" });
    await session.started;
    session.chooseSound({ kind: "soundRangeMode", mode: "night" });
    await expect.poll(() => started).toHaveLength(2);
    expect(started[1]).toBe("/media/7-2.m3u8 at 5 s");
    expect(groupAsks(asked)[1]).toMatchObject({ soundRangeMode: "night" });
  });

  it("asks a session's film with the viewer's sound and start, read at each ask", async () => {
    let asks = 0;
    const { asked, session } = sessionOf({
      kind: "group",
      credential: "member-1",
      soundRangeMode: "full",
      isDialogueBoostOn: false,
      start: () => {
        asks += 1;
        return { startPointMs: 1000 * asks };
      },
    });
    await session.started;
    session.chooseSound({ kind: "soundRangeMode", mode: "night" });
    await expect.poll(() => groupAsks(asked)).toHaveLength(2);
    expect(groupAsks(asked)).toEqual([
      expect.objectContaining({
        soundRangeMode: "full",
        isDialogueBoostOn: false,
        startPointMs: 1000,
      }),
      expect.objectContaining({
        soundRangeMode: "night",
        isDialogueBoostOn: false,
        startPointMs: 2000,
      }),
    ]);
  });

  it("asks a session's film off its ladder again for the dialogue boost turned on, which it has no mix of", async () => {
    const { asked, session } = sessionOf(
      { kind: "group", credential: "member-1", isDialogueBoostOn: false },
      { isOffItsLadder: true },
    );
    await session.started;
    session.chooseSound({ kind: "boost", isOn: true });
    await expect.poll(() => groupAsks(asked)).toHaveLength(2);
    expect(groupAsks(asked)[1]).toMatchObject({ isDialogueBoostOn: true });
    expect(whats(asked)).toContain("DELETE /playback/media-1 replaced");
  });

  it("asks nothing again for the boost turned off, or turned on over a film on its ladder", async () => {
    const off = sessionOf(
      { kind: "group", credential: "member-1", isDialogueBoostOn: true },
      { isOffItsLadder: true },
    );
    await off.session.started;
    off.session.chooseSound({ kind: "boost", isOn: false });
    const on = sessionOf({ kind: "group", credential: "member-2", isDialogueBoostOn: false });
    await on.session.started;
    on.session.chooseSound({ kind: "boost", isOn: true });
    expect(whats(off.asked)).toEqual(["POST /together/playback"]);
    expect(whats(on.asked)).toEqual(["POST /together/playback"]);
  });

  it("tells the view each decision, with when it was asked and when it was decided", async () => {
    const decided: string[] = [];
    const { session } = sessionOf(own, {
      more: {
        decided: (decision, times) => {
          decided.push(`${decision.mediaToken} ${String(times.decidedMs >= times.askedMs)}`);
        },
      },
    });
    await session.started;
    expect(decided).toEqual(["media-1 true"]);
  });
});
