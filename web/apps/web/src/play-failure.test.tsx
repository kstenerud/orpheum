// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { loadFailedAsksAtMost, type PlaybackFailure } from "@orpheum/player";
import {
  reportFailure,
  reportsSentMost,
  sendFailuresTo,
  type FailureFacts,
} from "@orpheum/sdk/problem";
import { startGateOf } from "@orpheum/sdk/start-gate";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes } from "./router.ts";
import {
  mediaBackAfterFailureMs,
  mediaBackAskAgainMs,
  mediaBackWaitSeconds,
  usePlaybackFailure,
} from "./playback-failure.ts";
import { IsAdminContext } from "./is-admin.ts";
import { Play } from "./play.tsx";
import {
  bodyField,
  fire,
  mount,
  playbackCauses,
  politeNotices,
  servedBy,
  settleAnswers,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("a connection too slow for the lowest quality", () => {
  // The owner, 2026-11-17: the dialog at the lowest quality (D506 §3) replaces the note (D506 §5).
  it("is no note under the film nor an alert: the dialog at the lowest quality says it (D506 §5)", async () => {
    const belowTheLowest = {
      url: "/api/v1/bytes/media/chunks/t/master.m3u8",
      startBitRateKbps: 1_896,
      qualityKbps: 1200,
      height: 480,
      isBelowTheLowest: true,
      isStartHeldByNodeSpeed: false,
      soundCarriedGainDb: 0,
      isReady: true,
      filmPictureKbps: 4000,
      linkSharePercent: 70,
      steadiness: 0,
    };
    const services = servedBy({
      "POST /playback": [200, directDecision({ onLadder: belowTheLowest })],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    expect(politeNotices(mounted.container).join(" ")).not.toContain("connection");
    const alerts = [...mounted.container.querySelectorAll('[role="alert"]')];
    expect(alerts.map((each) => each.textContent).join(" ")).not.toContain("connection");
  });
});

describe("a playback that fails (D241 §7)", () => {
  it("asks the server why, and tells an admin its file's folder is missing (R70)", async () => {
    const services = servedBy({
      "POST /playback": [200, directDecision()],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [
        200,
        { unavailable: { reason: "rootMissing", nodeName: "devnas", path: "/media/films" } },
      ],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(
      withServices(
        <IsAdminContext value={true}>
          <Play fileId={2} start={resumes} />
        </IsAdminContext>,
        services,
      ),
    );
    await fire(mounted.container.querySelector("video"), new Event("error"));
    expect(mounted.container.querySelector(".film-failed")?.textContent).toContain(
      "This cannot be played now: the folder /media/films on devnas is missing.",
    );
  });

  // The owner, 2026-10-21: the failure showed as text under the film while the spinner kept turning.
  it("is said over the picture, in the stage, with no waiting sign drawn and none under the film", async () => {
    const services = servedBy({
      "POST /playback": [200, directDecision()],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [
        200,
        { unavailable: { reason: "rootMissing", nodeName: "devnas", path: "/media/films" } },
      ],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(
      withServices(
        <IsAdminContext value={true}>
          <Play fileId={2} start={resumes} />
        </IsAdminContext>,
        services,
      ),
    );
    await fire(mounted.container.querySelector("video"), new Event("error"));
    const stage = mounted.container.querySelector(".film-player__stage");
    const note = stage?.querySelector(".film-failed");
    expect(note?.textContent).toContain("the folder /media/films on devnas is missing");
    expect(stage?.querySelector(".film-waits")?.hasAttribute("hidden")).toBe(true);
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
  });

  it("says the film could not play, not a prepared copy, for a film on its ladder (the owner's test, 2026-10-18)", async () => {
    const onLadder = {
      url: "/api/v1/bytes/media/chunks/t/master.m3u8",
      startBitRateKbps: 1_896,
      qualityKbps: 1200,
      height: 480,
      isBelowTheLowest: false,
      isStartHeldByNodeSpeed: false,
      soundCarriedGainDb: 0,
      isReady: true,
      filmPictureKbps: 4000,
      linkSharePercent: 70,
      steadiness: 0,
    };
    const services = servedBy({
      "POST /playback": [200, directDecision({ onLadder })],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await fire(mounted.container.querySelector("video"), new Event("error"));
    const alert = mounted.container.querySelector(".film-failed")?.textContent ?? "";
    expect(alert).toMatch(/^The film could not play: /u);
    expect(alert).not.toContain("prepared copy");
  });

  it("tells the server the player failed, in its own words (the owner's test, 2026-10-18)", async () => {
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const services = servedBy({
      "POST /playback": [200, directDecision()],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await fire(mounted.container.querySelector("video"), new Event("error"));
    expect(sent.some((text) => text.startsWith("Error: the player failed: "))).toBe(true);
    sendFailuresTo(() => undefined);
  });

  // The log had the viewer's words alone, in their language, the failure's code lost (D590 §2).
  // and the playback, by the number the core's log lines name it by (the owner, 2026-12-01)
  it("tells the server the failure's code, what the browser said, the file and the playback, apart from its words", async () => {
    const sent: (FailureFacts | undefined)[] = [];
    sendFailuresTo((_text, _level, facts) => sent.push(facts));
    const services = servedBy({
      "POST /playback": [200, directDecision()],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    const video = mounted.container.querySelector("video");
    if (video !== null) {
      Object.defineProperty(video, "error", {
        value: { code: 3, message: "PIPELINE_ERROR_DECODE" },
      });
    }
    await fire(video, new Event("error"));
    expect(sent).toContainEqual({
      code: "decode",
      whatFailed: "PIPELINE_ERROR_DECODE",
      fileId: 2,
      playbackId: 7,
    });
    sendFailuresTo(() => undefined);
  });

  it("tells the server what failed where the player says, which its words alone never did (staging, 2026-10-29)", async () => {
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    const services = servedBy({ "GET /files/2/availability": [200, {}] });
    let fail: ((seen: string, code: PlaybackFailure, whatFailed?: string) => void) | undefined;
    function Failing(): null {
      [, fail] = usePlaybackFailure({ askAbout: 2 });
      return null;
    }
    mounted = await mount(withServices(<Failing />, services));
    await act(async () => {
      fail?.(
        "the browser gave no reason",
        "unknown",
        "otherError internalException (fatal): x; status none",
      );
      await Promise.resolve();
    });
    expect(sent).toContainEqual(
      expect.stringMatching(
        /^Error: the player failed: the browser gave no reason \(otherError internalException \(fatal\): x; status none\)/u,
      ),
    );
    sendFailuresTo(() => undefined);
  });

  // A page that froze often spent the failures' bound, and the player's fatal failure that came after
  // reached no log (the logging audit, 2026-12-01).
  it("tells the server the player failed after the page's failures have spent their bound", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    for (let count = 0; count < reportsSentMost.failures; count += 1) {
      reportFailure(new Error("a failure"));
    }
    const services = servedBy({ "GET /files/2/availability": [200, {}] });
    let fail: ((seen: string, code: PlaybackFailure, whatFailed?: string) => void) | undefined;
    function Failing(): null {
      [, fail] = usePlaybackFailure({ askAbout: 2 });
      return null;
    }
    mounted = await mount(withServices(<Failing />, services));
    await act(async () => {
      fail?.("the film could not be loaded", "network");
      await Promise.resolve();
    });
    expect(sent).toContainEqual(expect.stringMatching(/^Error: the player failed: /u));
    sendFailuresTo(() => undefined);
    vi.restoreAllMocks();
  });

  it("keeps the player's own words when the file can be read", async () => {
    const services = servedBy({
      "POST /playback": [200, directDecision()],
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback/t/report": [200, {}],
      "DELETE /playback/t": [204, null],
    });
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    await fire(mounted.container.querySelector("video"), new Event("error"));
    const alert = mounted.container.querySelector(".film-failed")?.textContent ?? "";
    expect(alert).not.toContain("cannot be played now");
    expect(alert).not.toBe("");
  });
});

/**
 * Where each playback the page opened again after its first stood as its video loaded, and whether
 * it was held paused, as the person had it, or played at once: the playback playing now's, as the
 * page shows one at a time.
 */
function openedAgain(heard: readonly Heard[]): { positionMs: number; isPaused: boolean }[] {
  const video = mounted?.container.querySelector("video");
  if (playbackCauses(heard).length < 2 || video === null || video === undefined) {
    return [];
  }
  video.dispatchEvent(new Event("loadedmetadata"));
  video.dispatchEvent(new Event("loadstart"));
  return [{ positionMs: video.currentTime * 1000, isPaused: !startGateOf(video).isWaiting() }];
}

describe("a playback its film's being unreachable stopped (the owner, 2026-10-21)", () => {
  it("asks again until the film can be read, then is opened again from where it stood", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const unavailable = {
        unavailable: {
          reason: "rootMissing",
          nodeName: "orpheum",
          path: "/tank/media/video/movies",
        },
      };
      const heard: Heard[] = [];
      const services = servedBy(
        {
          "POST /playback": [
            [200, directDecision()],
            [200, { ...directDecision(), mediaToken: "again" }],
          ],
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "GET /files/2/availability": [
            [200, unavailable],
            [200, unavailable],
            [200, {}],
          ],
          "POST /playback/again/report": [200, {}],
          "PUT /playback/again/wants": [204, null],
          "DELETE /playback/again": [204, null],
          "POST /playback/t/report": [200, {}],
          "DELETE /playback/t": [204, null],
        },
        heard,
      );
      mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
      await fire(mounted.container.querySelector("video"), new Event("error"));
      // A viewer's words: plain, naming no folder (R70).
      expect(mounted.container.querySelector(".film-failed")?.textContent).toContain(
        "This cannot be played now.",
      );
      const asks = (): Heard[] =>
        heard.filter((each) => each.methodAndPath.endsWith("/availability"));
      await settleUntil(() => asks().length === 2); // asked again at once, held, still unreachable
      expect(asks()[1]?.query).toBe(`?waitSeconds=${String(mediaBackWaitSeconds)}`);
      expect(openedAgain(heard)).toEqual([]);
      act(() => {
        vi.advanceTimersByTime(mediaBackAskAgainMs);
      });
      await settleUntil(() => playbackCauses(heard).length > 1);
      await settleAnswers();
      expect(openedAgain(heard)).toEqual([{ positionMs: 0, isPaused: true }]);
      act(() => {
        vi.advanceTimersByTime(3 * mediaBackAfterFailureMs);
      });
      expect(playbackCauses(heard)).toEqual(["playPage", "mediaBack"]); // told once
      expect(asks()).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is opened again once, though the page draws itself again as it opens it (staging, 2026-10-21)", async () => {
    // The page holds the film it played on screen while it asks for the new playback, drawn again
    // with a new onMediaBack; a page that asked again whether the film could be read then was told
    // at once that it could, and opened it a second time, 60 ms after the first.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const unavailable = {
        unavailable: { reason: "rootMissing", nodeName: "orpheum", path: "/tank/media/video" },
      };
      const heard: Heard[] = [];
      const services = servedBy(
        {
          "GET /files/2/waits": [200, {}],
          "GET /files/2/up-next": [200, {}],
          "GET /files/2/trickplay": [404, {}],
          "POST /playback": [
            [200, directDecision()],
            [200, directDecision({ mediaToken: "again" })],
          ],
          "GET /files/2/availability": [
            [200, unavailable],
            [200, unavailable],
            [200, {}],
          ],
          "POST /playback/t/report": [200, {}],
          "DELETE /playback/t": [204, null],
          "POST /playback/again/report": [200, {}],
          "DELETE /playback/again": [204, null],
        },
        heard,
      );
      services.session.signIn("token");
      mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
      await fire(mounted.container.querySelector("video"), new Event("error"));
      const asks = (): Heard[] =>
        heard.filter((each) => each.methodAndPath.endsWith("/availability"));
      await settleUntil(() => asks().length === 2);
      act(() => {
        vi.advanceTimersByTime(mediaBackAskAgainMs);
      });
      await settleUntil(() => playbackCauses(heard).length === 2);
      act(() => {
        vi.advanceTimersByTime(3 * mediaBackAfterFailureMs);
      });
      let turns = 0;
      await settleUntil(() => (turns += 1) > 20); // what a second opening would ask, answered
      expect(playbackCauses(heard)).toEqual(["playPage", "mediaBack"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** MediaError.MEDIA_ERR_NETWORK, which happy-dom does not define. */
const networkMediaErrorCode = 2;

/** Fails the page's video as a load that stopped for good does: its media could not be fetched. */
async function failLoading(container: HTMLElement): Promise<void> {
  const video = container.querySelector("video");
  if (video !== null) {
    Object.defineProperty(video, "error", { value: { code: networkMediaErrorCode } });
  }
  await fire(video, new Event("error"));
}

/** What the test's server answers, by method and path. */
type Served = Parameters<typeof servedBy>[0];

describe("a load that failed for good while its film can be read (the backstop, playback-assembled-once.md phase 3c)", () => {
  /** The Play page's film 2, each of its playbacks by its token, its film readable throughout. */
  function servedReadable(heard: Heard[]): ReturnType<typeof servedBy> {
    const tokens = ["t", "a", "b", "c", "d"];
    const answers: Served = {
      "GET /files/2/waits": [200, {}],
      "GET /files/2/up-next": [200, {}],
      "GET /files/2/trickplay": [404, {}],
      "GET /files/2/availability": [200, {}],
      "POST /playback": tokens.map((mediaToken) => [200, directDecision({ mediaToken })] as const),
      ...Object.fromEntries(
        tokens.flatMap((token): [string, Served[string]][] => [
          [`POST /playback/${token}/report`, [200, {}]],
          [`DELETE /playback/${token}`, [204, null]],
        ]),
      ),
    };
    const services = servedBy(answers, heard);
    services.session.signIn("token");
    return services;
  }

  it("asks its playback again where it stood, at most three times in its opening, then says it failed", async () => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "performance"],
      shouldAdvanceTime: true,
    });
    try {
      const heard: Heard[] = [];
      mounted = await mount(
        withServices(<Play fileId={2} start={resumes} />, servedReadable(heard)),
      );
      await settleUntil(() => playbackCauses(heard).length === 1);
      for (let asked = 1; asked <= loadFailedAsksAtMost; asked += 1) {
        const container = mounted.container;
        await failLoading(container);
        act(() => {
          vi.advanceTimersByTime(mediaBackAfterFailureMs); // each again within a minute: a short wait
        });
        await settleUntil(() => playbackCauses(heard).length === asked + 1);
      }
      expect(playbackCauses(heard)).toEqual(["playPage", "mediaBack", "mediaBack", "mediaBack"]);
      await failLoading(mounted.container);
      act(() => {
        vi.advanceTimersByTime(3 * mediaBackAfterFailureMs);
      });
      let turns = 0;
      await settleUntil(() => (turns += 1) > 20); // what a fourth ask would send, answered
      expect(playbackCauses(heard)).toHaveLength(1 + loadFailedAsksAtMost);
      expect(mounted.container.querySelector(".film-failed")?.textContent ?? "").not.toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks nothing again after a failure that was not a load's", async () => {
    const heard: Heard[] = [];
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, servedReadable(heard)));
    await settleUntil(() => playbackCauses(heard).length === 1);
    await fire(mounted.container.querySelector("video"), new Event("error"));
    await settleUntil(() => heard.some((each) => each.methodAndPath.endsWith("/availability")));
    let turns = 0;
    await settleUntil(() => (turns += 1) > 20);
    expect(playbackCauses(heard)).toEqual(["playPage"]);
  });
});

/** How long a load that has left a player unable to play lasts before it counts as a stall (D247 §2). */
const slowLoadMs = 8000;

describe("a page that failed reports no stalls (D533 §3)", () => {
  /**
   * Mounts a film's page whose player is asked to play and has loaded nothing, as on staging
   * (2026-11-22): its first load counts as a stall each slowLoadMs. Returns the requests heard and
   * the video.
   */
  async function mountWaitingToLoad(): Promise<{
    readonly heard: Heard[];
    readonly video: HTMLVideoElement;
  }> {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [200, directDecision()],
        "GET /files/2/waits": [200, {}],
        "GET /files/2/up-next": [200, {}],
        "GET /files/2/trickplay": [404, {}],
        "GET /files/2/availability": [200, {}],
        "POST /playback/t/report": [200, {}],
        "DELETE /playback/t": [204, null],
      },
      heard,
    );
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    const video = mounted.container.querySelector("video");
    if (video === null) {
      throw new Error("no video");
    }
    await fire(video, new Event("loadstart")); // asked to play, nothing loaded yet
    return { heard, video };
  }

  /** The stalls the reports heard carry. */
  function stallsHeard(heard: readonly Heard[]): unknown[] {
    return heard
      .filter((each) => each.methodAndPath === "POST /playback/t/report")
      .flatMap((each) => {
        const stalls: unknown = bodyField(each, "stalls");
        return Array.isArray(stalls) ? (stalls as unknown[]) : [];
      });
  }

  it("reports the stall of a player waiting to load that has not failed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const { heard } = await mountWaitingToLoad();
      act(() => {
        vi.advanceTimersByTime(slowLoadMs);
      });
      await settleUntil(() => stallsHeard(heard).length > 0);
      expect(stallsHeard(heard)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports no stall of its player once the page shows the film could not play", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    try {
      const { heard, video } = await mountWaitingToLoad();
      await fire(video, new Event("error"));
      expect(mounted?.container.querySelector(".film-failed")).not.toBeNull();
      for (let wait = 0; wait < 3; wait += 1) {
        act(() => {
          vi.advanceTimersByTime(slowLoadMs);
        });
        let turns = 0;
        await settleUntil(() => (turns += 1) > 5); // what a stall would send, answered
      }
      expect(stallsHeard(heard)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
