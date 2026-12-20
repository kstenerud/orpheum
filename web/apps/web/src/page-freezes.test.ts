// SPDX-License-Identifier: MPL-2.0

import { reportFailure, reportsSentMost, sendFailuresTo } from "@orpheum/sdk/problem";
import { mainThreadSampleMs } from "@orpheum/sdk-web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isFilmPlayingOn,
  pageFreezeReportEveryMs,
  reportPageFreezes,
  type FilmsPage,
} from "./page-freezes.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A page watched for freezes on screen, its long tasks told by the test, its reports kept. */
function watched(screen = "series-page"): {
  readonly reports: string[];
  readonly task: (startMs: number, durationMs: number, cause?: string) => void;
  readonly page: { isHidden: boolean; isFilmPlaying: boolean };
  readonly stop: () => void;
} {
  const reports: string[] = [];
  const page = { isHidden: false, isFilmPlaying: false };
  let told: ((startMs: number, durationMs: number, cause?: string) => void) | undefined;
  const stop = reportPageFreezes(
    { screen: () => screen, isFilmPlaying: () => page.isFilmPlaying },
    {
      nowMs: () => Date.now(),
      isHidden: () => page.isHidden,
      longTasks: (task) => {
        told = task;
        return () => {
          told = undefined;
        };
      },
      report: (text) => reports.push(text),
    },
  );
  return {
    reports,
    task: (startMs, durationMs, cause) => told?.(startMs, durationMs, cause),
    page,
    stop,
  };
}

describe("a page's freezes, told to the core's log on every screen (the Fire TV's stuck focus, 2026-10-30)", () => {
  it("tells a freeze of a second or more with the screen, whether a film played and whether the page was hidden", () => {
    const { reports, task, page, stop } = watched();
    task(0, 999);
    expect(reports).toEqual([]);
    task(0, 2300);
    expect(reports).toEqual([
      "the page froze 2.3 s (long task) on screen=series-page filmPlaying=false hidden=false",
    ]);
    vi.advanceTimersByTime(pageFreezeReportEveryMs);
    page.isHidden = true;
    page.isFilmPlaying = true;
    task(0, 1500);
    expect(reports.at(-1)).toBe(
      "the page froze 1.5 s (long task) on screen=series-page filmPlaying=true hidden=true",
    );
    stop();
    task(0, 5000);
    expect(reports).toHaveLength(2);
  });

  it("tells a long animation frame's freeze with what took its time (the web guidance, 2026-11-11)", () => {
    const { reports, task, stop } = watched("home");
    task(
      0,
      4400,
      "longest script event-listener keydown (index.js:120) 4300 ms, forced layout 4100 ms",
    );
    stop();
    expect(reports).toEqual([
      "the page froze 4.4 s (long animation frame: longest script event-listener keydown" +
        " (index.js:120) 4300 ms, forced layout 4100 ms) on screen=home filmPlaying=false hidden=false",
    ]);
  });

  it("writes a freeze to the console as a freeze, not as a request that failed (the owner, 2026-11-01)", () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let told: ((startMs: number, durationMs: number) => void) | undefined;
    const stop = reportPageFreezes(
      { screen: () => "series-page", isFilmPlaying: () => false },
      {
        nowMs: () => Date.now(),
        isHidden: () => false,
        longTasks: (task) => {
          told = task;
          return () => {
            told = undefined;
          };
        },
      },
    );
    told?.(0, 2000);
    stop();
    expect(written).toHaveBeenCalledWith(
      "Orpheum:",
      "the page froze 2.0 s (long task) on screen=series-page filmPlaying=false hidden=false",
    );
    written.mockRestore();
  });

  // A page that froze often spent the bound its failures share before the player's fatal failure
  // came (the logging audit, 2026-12-01).
  it("sends its freezes within their own bound, leaving the failures' whole", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: string[] = [];
    sendFailuresTo((text) => sent.push(text));
    let told: ((startMs: number, durationMs: number) => void) | undefined;
    const stop = reportPageFreezes(
      { screen: () => "home", isFilmPlaying: () => false },
      {
        nowMs: () => Date.now(),
        isHidden: () => false,
        longTasks: (task) => {
          told = task;
          return () => {
            told = undefined;
          };
        },
      },
    );
    for (let count = 0; count < reportsSentMost.freezes + 3; count += 1) {
      told?.(0, 2000);
      vi.advanceTimersByTime(pageFreezeReportEveryMs);
    }
    stop();
    expect(sent).toHaveLength(reportsSentMost.freezes);
    for (let count = 0; count < reportsSentMost.failures; count += 1) {
      reportFailure(new Error("a failure"));
    }
    expect(sent.filter((text) => text === "Error: a failure")).toHaveLength(
      reportsSentMost.failures,
    );
    sendFailuresTo(() => undefined);
    vi.restoreAllMocks();
  });

  it("tells at most one report each pageFreezeReportEveryMs, those within it together at its end", () => {
    const { reports, task } = watched("home");
    task(0, 1200);
    vi.advanceTimersByTime(1000);
    task(0, 3400);
    task(0, 1100);
    expect(reports).toHaveLength(1);
    vi.advanceTimersByTime(pageFreezeReportEveryMs - 1000 - 1);
    expect(reports).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(reports).toEqual([
      "the page froze 1.2 s (long task) on screen=home filmPlaying=false hidden=false",
      "the page froze 3.4 s (long task) on screen=home filmPlaying=false hidden=false; 1 more since, the longest 3.4 s",
    ]);
  });

  it("where the browser reports no long tasks, tells a timer late on a shown page, never one a hidden page slowed", () => {
    const reports: string[] = [];
    const page = { isHidden: false };
    let lateMs = 0;
    const stop = reportPageFreezes(
      { screen: () => "home", isFilmPlaying: () => false },
      {
        // The page's clock runs ahead of the timers by lateMs, as a frozen page's does.
        nowMs: () => Date.now() + lateMs,
        isHidden: () => page.isHidden,
        longTasks: undefined,
        report: (text) => reports.push(text),
      },
    );
    lateMs += 2000;
    vi.advanceTimersByTime(mainThreadSampleMs);
    expect(reports).toEqual([
      "the page froze 2.0 s (timer late) on screen=home filmPlaying=false hidden=false",
    ]);
    vi.advanceTimersByTime(pageFreezeReportEveryMs);
    page.isHidden = true;
    lateMs += 30_000;
    vi.advanceTimersByTime(mainThreadSampleMs * 3);
    expect(reports).toHaveLength(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("a freeze's playback (proposals-2026-12-02 E6)", () => {
  it("is sent with the playback this device plays, its line joined to the core's of it", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: { text: string; playbackId: number | undefined }[] = [];
    sendFailuresTo((text, _level, facts) => sent.push({ text, playbackId: facts?.playbackId }));
    let told: ((startMs: number, durationMs: number) => void) | undefined;
    let playbackId: number | undefined = 812;
    const stop = reportPageFreezes(
      { screen: () => "play", isFilmPlaying: () => true, playbackId: () => playbackId },
      {
        nowMs: () => Date.now(),
        isHidden: () => false,
        longTasks: (task) => {
          told = task;
          return () => {
            told = undefined;
          };
        },
      },
    );
    told?.(0, 2000);
    vi.advanceTimersByTime(pageFreezeReportEveryMs);
    playbackId = undefined;
    told?.(0, 2000);
    stop();
    expect(sent.map((each) => each.playbackId)).toEqual([812, undefined]);
    sendFailuresTo(() => undefined);
    vi.restoreAllMocks();
  });
});

describe("whether a film plays on the page", () => {
  it("is whether any of its videos plays", () => {
    const video = (
      isPaused: boolean,
      hasEnded = false,
    ): Pick<HTMLMediaElement, "paused" | "ended"> => ({
      paused: isPaused,
      ended: hasEnded,
    });
    const page = (videos: Pick<HTMLMediaElement, "paused" | "ended">[]): FilmsPage => ({
      querySelectorAll: () => videos,
    });
    expect(isFilmPlayingOn(page([]))).toBe(false);
    expect(isFilmPlayingOn(page([video(true), video(false, true)]))).toBe(false);
    expect(isFilmPlayingOn(page([video(true), video(false)]))).toBe(true);
  });
});
