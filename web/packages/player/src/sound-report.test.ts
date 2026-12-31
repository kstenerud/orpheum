// SPDX-License-Identifier: MPL-2.0

import { soundChangedBy } from "@orpheum/sdk/sound-change-cause";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VideoElement } from "@orpheum/sdk/media-element";
import { lastMinuteOf, rememberPlayerEvent } from "./recent-events.ts";
import {
  PlayReporter,
  volumeChangeSettlesMs,
  type PlayReport,
  type PlaySoundHole,
  type PlaySoundQuiet,
  type PlayVolumeChange,
} from "./report.ts";
import { playerFoundSoundHoleEvent, type SoundHoleFound } from "./sound-hole.ts";
import { soundQuietReadEveryMs } from "./sound-quiet.ts";
import { reportSound } from "./sound-report.ts";
import { markProblemReportOpened } from "./problem-report-mark.ts";

/** A reporter whose clock the test sets and whose reports it keeps. */
function fakeReporter(): {
  reporter: PlayReporter;
  sent: PlayReport[];
  setNow: (ms: number) => void;
} {
  let now = 0;
  let seq = 0;
  const sent: PlayReport[] = [];
  const reporter = new PlayReporter(
    (report) => {
      sent.push(report);
      return Promise.resolve();
    },
    () => ++seq,
    () => now,
  );
  return {
    reporter,
    sent,
    setNow: (ms) => {
      now = ms;
    },
  };
}

const quiet: PlaySoundQuiet = {
  kind: "quiet",
  positionMs: 58_000,
  quietForMs: 2000,
  decodedBytes: 912_000,
  volume: 0.8,
};

const hole: PlaySoundHole = {
  positionMs: 57_000,
  holeStartMs: 58_000,
  holeEndMs: 58_380,
  after: "seek",
  videoBuffered: "40.00-90.00",
  audioBuffered: "40.00-58.00 58.38-90.00",
};

/** A volume change of cause to level. */
function volume(level: number, cause: PlayVolumeChange["cause"]): PlayVolumeChange {
  return { positionMs: 1000, volume: level, isMuted: false, cause };
}

describe("a play report's sound and problem reports (D898)", () => {
  it("sends the sound gone quiet, a hole in it and a problem report at once, and each once", async () => {
    const { reporter, sent } = fakeReporter();
    reporter.recordSoundQuiet(quiet);
    await Promise.resolve();
    reporter.recordSoundHole(hole);
    await Promise.resolve();
    reporter.recordProblemReportOpened({
      positionMs: 61_000,
      recentEvents: ["seek to 57.0 s -4.0 s"],
    });
    await Promise.resolve();
    expect(
      sent.map((report) => [report.soundQuiets, report.soundHoles, report.problemReportsOpened]),
    ).toEqual([
      [[quiet], undefined, undefined],
      [undefined, [hole], undefined],
      [undefined, undefined, [{ positionMs: 61_000, recentEvents: ["seek to 57.0 s -4.0 s"] }]],
    ]);
  });

  it("sends a volume change with the next report, a slider's steps of one cause as where it came to rest", () => {
    const { reporter, sent, setNow } = fakeReporter();
    reporter.recordVolumeChange(volume(0.9, "control"));
    setNow(volumeChangeSettlesMs - 100);
    reporter.recordVolumeChange(volume(0.6, "control"));
    setNow(volumeChangeSettlesMs * 2);
    reporter.recordVolumeChange(volume(0.6, "keyboard"));
    expect(sent).toEqual([]);
    reporter.flush(1000);
    expect(sent[0]?.volumeChanges).toEqual([volume(0.6, "control"), volume(0.6, "keyboard")]);
  });
});

/** A stand-in film: where it is, its sound, and its events. */
class FakeVideo extends EventTarget {
  currentTime = 0;
  /* eslint-disable @typescript-eslint/naming-convention -- HTMLMediaElement's own names, which this stands in for */
  paused = false;
  seeking = false;
  ended = false;
  muted = false;
  volume = 1;
  /* eslint-enable @typescript-eslint/naming-convention -- the fake's own names follow */
  webkitAudioDecodedByteCount: number | undefined = 0;
}

describe("reporting a playing film's sound (D898)", () => {
  let nowMs = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    nowMs = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Reports a FakeVideo's sound to a stand-in reporter, which keeps what it is told. */
  function reported(): {
    video: FakeVideo;
    reporter: {
      recordSoundQuiet: ReturnType<typeof vi.fn>;
      recordSoundHole: ReturnType<typeof vi.fn>;
      recordVolumeChange: ReturnType<typeof vi.fn>;
      recordProblemReportOpened: ReturnType<typeof vi.fn>;
    };
    stop: () => void;
  } {
    const video = new FakeVideo();
    const reporter = {
      recordSoundQuiet: vi.fn(),
      recordSoundHole: vi.fn(),
      recordVolumeChange: vi.fn(),
      recordProblemReportOpened: vi.fn(),
    };
    const stop = reportSound(video as unknown as VideoElement, reporter, () => nowMs);
    return { video, reporter, stop };
  }

  it("reports the sound gone quiet while the picture plays on", () => {
    const { video, reporter } = reported();
    for (let read = 0; read < 10; read++) {
      nowMs += soundQuietReadEveryMs;
      video.currentTime += soundQuietReadEveryMs / 1000;
      video.webkitAudioDecodedByteCount = read < 3 ? read * 1000 : 2000;
      vi.advanceTimersByTime(soundQuietReadEveryMs);
    }
    expect(reporter.recordSoundQuiet).toHaveBeenCalledTimes(1);
    expect(reporter.recordSoundQuiet).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "quiet", positionMs: 1500, decodedBytes: 2000, volume: 1 }),
    );
  });

  it("reports each hole the player found in the sound alone, in ms", () => {
    const { video, reporter } = reported();
    const found: SoundHoleFound = {
      startS: 58,
      endS: 58.38,
      positionS: 57,
      after: "seek",
      videoBuffered: "40.00-90.00",
      audioBuffered: "40.00-58.00 58.38-90.00",
    };
    video.dispatchEvent(new CustomEvent(playerFoundSoundHoleEvent, { detail: found }));
    expect(reporter.recordSoundHole).toHaveBeenCalledWith(hole);
  });

  it("reports each volume change with the cause its code said, and the browser's where none", () => {
    const { video, reporter } = reported();
    video.currentTime = 12;
    soundChangedBy(video, "keyboard", () => nowMs);
    video.muted = true;
    video.dispatchEvent(new Event("volumechange"));
    nowMs += 5000;
    video.volume = 0.4;
    video.dispatchEvent(new Event("volumechange"));
    expect(reporter.recordVolumeChange.mock.calls).toEqual([
      [{ positionMs: 12_000, volume: 1, isMuted: true, cause: "keyboard" }],
      [{ positionMs: 12_000, volume: 0.4, isMuted: true, cause: "browser" }],
    ]);
  });

  it("reports a problem report opened with the player's last minute", () => {
    const { video, reporter, stop } = reported();
    rememberPlayerEvent(video, "seek to 10.0 s", nowMs);
    nowMs += 70_000;
    video.currentTime = 80;
    video.dispatchEvent(new Event("pause"));
    nowMs += 2000;
    markProblemReportOpened(video);
    expect(reporter.recordProblemReportOpened).toHaveBeenCalledWith({
      positionMs: 80_000,
      recentEvents: ["pause at 80.0 s -2.0 s"],
    });
    stop();
    markProblemReportOpened(video);
    expect(reporter.recordProblemReportOpened).toHaveBeenCalledTimes(1);
    expect(lastMinuteOf(video, nowMs).at(-1)).toBe("problem report opened -0.0 s");
  });
});
