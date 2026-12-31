// SPDX-License-Identifier: MPL-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  nextSoundQuiet,
  soundQuietAfterMs,
  soundQuietReadEveryMs,
  soundQuietStart,
  watchSoundGoneQuiet,
  type SoundQuietChange,
  type SoundQuietState,
  type SoundReading,
  type SoundWatchedFilm,
} from "./sound-quiet.ts";

/** A reading of a film playing and heard, at nowMs and positionS, its count at decodedBytes. */
function reading(nowMs: number, positionS: number, decodedBytes: number): SoundReading {
  return { nowMs, positionS, decodedBytes, isPlaying: true, isHeard: true };
}

/** The changes readings say, read in turn from soundQuietStart. */
function changesOf(readings: readonly SoundReading[]): SoundQuietChange[] {
  let state: SoundQuietState = soundQuietStart;
  const changes: SoundQuietChange[] = [];
  for (const each of readings) {
    const next = nextSoundQuiet(state, each);
    state = next.state;
    if (next.change !== undefined) {
      changes.push(next.change);
    }
  }
  return changes;
}

describe("telling a film's sound gone quiet from its decoded count (D898 §1)", () => {
  it("says quiet once the count has not grown for 2 s while the film plays on, and once only", () => {
    const changes = changesOf([
      reading(0, 10, 1000),
      reading(500, 10.5, 2000),
      reading(1000, 11, 2000),
      reading(1500, 11.5, 2000),
      reading(2000, 12, 2000),
      reading(2500, 12.5, 2000),
      reading(3000, 13, 2000),
      reading(3500, 13.5, 2000),
    ]);
    expect(changes).toEqual([
      { kind: "quiet", positionS: 10.5, quietForMs: soundQuietAfterMs, decodedBytes: 2000 },
    ]);
  });

  it("says the sound back, and for how long it was quiet, once the count grows again", () => {
    const changes = changesOf([
      reading(0, 10, 1000),
      reading(500, 10.5, 2000),
      reading(2500, 12.5, 2000),
      reading(4000, 14, 2000),
      reading(4500, 14.5, 3000),
    ]);
    expect(changes.map((change) => change.kind)).toEqual(["quiet", "back"]);
    expect(changes[1]).toEqual({
      kind: "back",
      positionS: 14.5,
      quietForMs: 4000,
      decodedBytes: 3000,
    });
  });

  it("says nothing of a count still while the film is paused, muted or at no volume", () => {
    const still = (
      nowMs: number,
      positionS: number,
      rest: Partial<SoundReading>,
    ): SoundReading => ({
      ...reading(nowMs, positionS, 2000),
      ...rest,
    });
    expect(
      changesOf([
        reading(0, 10, 1000),
        reading(500, 10.5, 2000),
        still(1500, 11.5, { isPlaying: false }),
        still(2500, 12.5, { isHeard: false }),
        still(3500, 13.5, { isHeard: false }),
        still(4000, 14, { isPlaying: false }),
      ]),
    ).toEqual([]);
  });

  it("says nothing while the position stands, nor of a film whose count never grew", () => {
    expect(
      changesOf([reading(0, 10, 1000), reading(500, 10.5, 2000), reading(3000, 10.5, 2000)]),
    ).toEqual([]);
    expect(changesOf([reading(0, 10, 0), reading(2500, 12.5, 0), reading(5000, 15, 0)])).toEqual(
      [],
    );
  });
});

/**
 * A film playing and heard (video), its engine's count starting at decoded (undefined for an engine
 * that does not count its sound), with its own clock.
 */
class PlayingFilm {
  readonly video: {
    currentTime: number;
    webkitAudioDecodedByteCount: number | undefined;
  } & SoundWatchedFilm;
  nowMs = 0;

  constructor(decoded: number | undefined) {
    this.video = {
      currentTime: 0,
      paused: false,
      seeking: false,
      ended: false,
      muted: false,
      volume: 1,
      webkitAudioDecodedByteCount: decoded,
    };
  }

  /** Plays on for ms, the position moving with the clock, the count growing by grows each read. */
  play(ms: number, grows: number): void {
    for (let played = 0; played < ms; played += soundQuietReadEveryMs) {
      this.nowMs += soundQuietReadEveryMs;
      this.video.currentTime += soundQuietReadEveryMs / 1000;
      const decoded = this.video.webkitAudioDecodedByteCount;
      this.video.webkitAudioDecodedByteCount = decoded === undefined ? undefined : decoded + grows;
      vi.advanceTimersByTime(soundQuietReadEveryMs);
    }
  }
}

describe("watching a playing film's sound (D898 §1)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells of the sound gone quiet and come back as the video plays", () => {
    const film = new PlayingFilm(0);
    const changes: SoundQuietChange[] = [];
    const stop = watchSoundGoneQuiet(
      film.video,
      (change) => changes.push(change),
      () => film.nowMs,
    );
    film.play(2000, 500);
    film.play(3000, 0);
    expect(changes.map((change) => change.kind)).toEqual(["quiet"]);
    film.play(1000, 500);
    expect(changes.map((change) => change.kind)).toEqual(["quiet", "back"]);
    stop();
    film.play(3000, 0);
    expect(changes).toHaveLength(2);
  });

  it("reads nothing where the engine does not count its sound", () => {
    const film = new PlayingFilm(undefined);
    const onChange = vi.fn();
    watchSoundGoneQuiet(film.video, onChange, () => film.nowMs);
    expect(vi.getTimerCount()).toBe(0);
    film.play(5000, 0);
    expect(onChange).not.toHaveBeenCalled();
  });
});
