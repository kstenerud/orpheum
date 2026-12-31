// SPDX-License-Identifier: MPL-2.0

import type { VideoElement } from "@orpheum/sdk/media-element";

/**
 * HTMLMediaElement's HAVE_FUTURE_DATA: a video ready below it has not the data to play on, and its
 * time stands though it is not paused.
 */
const hasFutureData = 3;

/** Whether video's time stands: paused, or playing but waiting for data. */
export function isStanding(video: Pick<VideoElement, "paused" | "readyState">): boolean {
  return video.paused || video.readyState < hasFutureData;
}

/**
 * The events of a video at which its time and the wall's clock can part: a seek, a play, a pause, a
 * change of rate, a wait for data and the play on after it.
 */
export const timePartingEvents = [
  "seeked",
  "play",
  "pause",
  "ratechange",
  "waiting",
  "stalled",
  "playing",
] as const;

/**
 * How far, in seconds, a reading of a video's `currentTime` may stand from its steady time before the
 * steady time takes that reading as its own (D708 §1): above the 230 ms a Chromecast's `currentTime`
 * goes on by at once after standing for up to 5 frames (D706 §5), so its jumps never move the steady
 * time, and below a line drawn off its words by a third of a second, which a viewer sees. A justified
 * constant.
 */
const mostApartSeconds = 0.3;

/**
 * How long, in ms of the wall's clock, a playing video's `currentTime` may read the same before its
 * steady time stops counting on and stands at it (D708 §1): about three times the longest a
 * Chromecast's stood, 5 frames at 29 a second, 172 ms (D706 §5), so a video that only reads in jumps
 * goes on counting, while one that has stopped going on without saying so is caught within half a
 * second, the steady time never more than mostApartSeconds ahead of it meanwhile. A justified
 * constant.
 */
const longestStandMs = 500;

/**
 * How long, in ms of the wall's clock, a steady time is seen to lead its video's `currentTime` before
 * it is set back by the least it led (D708 §1): many times a Chromecast's longest stand (D706 §5), so
 * some reading in it is a fresh one, and short enough that a video running a little slower than the
 * wall's clock is never led by more than a few ms. A justified constant.
 */
const settleMs = 2000;

/** The fewest readings a lead is judged from: fewer may all have been taken while the time stood. */
const fewestReadings = 4;

/**
 * How far ahead, in seconds, a reading at a `timeupdate` moves a steady time before its user is told
 * (D708 §1): the clock's step (D691), below which what waits for a time wakes no later for it. A
 * justified constant.
 */
const toldAheadSeconds = 0.05;

/** A reading of a video's `currentTime`, when it was taken, and the rate counted on from it. */
interface Reading {
  readonly time: number;
  readonly wallMs: number;
  readonly rate: number;
  /** Whether the video's time went on as it was taken; false while it stood. */
  readonly isGoingOn: boolean;
}

/** A video's time counted by the wall's clock, steadier than its `currentTime` (D708 §1). */
export interface SteadyTime {
  /** The video's time now, in seconds. */
  readonly now: () => number;
  readonly stop: () => void;
}

/** The video's time counted from reading at wallMs, at its rate; undefined while it stood. */
function countedFrom(reading: Reading | undefined, wallMs: number): number | undefined {
  if (reading?.isGoingOn !== true) {
    return undefined;
  }
  return reading.time + ((wallMs - reading.wallMs) / 1000) * reading.rate;
}

/** The least a steady time led its video's readings since sinceMs, over count readings. */
interface Lead {
  readonly sinceMs: number;
  readonly least: number;
  readonly count: number;
}

/** No lead yet, counted from wall. */
function noLead(wall: number): Lead {
  return { sinceMs: wall, least: Infinity, count: 0 };
}

/**
 * lead after a reading the steady time led by led seconds, at wall; and how far back the steady time is
 * set for it: by the least it led, once it has led for settleMs over fewestReadings, 0 until then.
 */
function ledBy(lead: Lead, led: number, wall: number): { lead: Lead; back: number } {
  const next = { sinceMs: lead.sinceMs, least: Math.min(lead.least, led), count: lead.count + 1 };
  if (wall - next.sinceMs < settleMs || next.count < fewestReadings) {
    return { lead: next, back: 0 };
  }
  return { lead: noLead(wall), back: next.least };
}

/**
 * Whether video's time goes on, asked with each reading of its `currentTime`, time, at wall: not while
 * it stands (isStanding), nor once it has read the same for longer than longestStandMs though it
 * plays, a stand counted from the last reading while it stood, not from before a pause.
 */
function goingOnOf(
  video: Pick<VideoElement, "paused" | "readyState">,
): (time: number, wall: number) => boolean {
  // The video's currentTime last read, and when it was first read so.
  let seen = { time: Number.NaN, wallMs: 0 };
  return (time, wall) => {
    const isStood = isStanding(video);
    if (time !== seen.time || isStood) {
      seen = { time, wallMs: wall };
    }
    return !isStood && wall - seen.wallMs <= longestStandMs;
  };
}

/**
 * video's steady time (D708 §1): its time counted by the wall's clock, wallMs, in ms, from a reading
 * of its `currentTime`, at its `playbackRate`, so a `currentTime` that stands for frames and then
 * jumps, as a Chromecast's does (D706 §5), does not move what is timed by it. A `currentTime` that
 * stands is behind the video, never ahead of it, so the steady time follows the furthest reading: one
 * ahead of it is taken at once, also at the video's `timeupdate`, where onAhead is called when it
 * moved the steady time on by more than toldAheadSeconds; one it has led by some least amount for
 * settleMs sets it back by that. It takes a new reading too at each event where the two can part
 * (timePartingEvents), at a change of rate, and whenever a reading is further behind it than
 * mostApartSeconds. While the video's time stands (isStanding), or while its `currentTime` has read
 * the same for longer than longestStandMs though it plays, it is the reading itself, never counted on
 * past a video that is not going on.
 */
export function steadyTimeOf(
  video: VideoElement,
  wallMs: () => number,
  onAhead: () => void = () => undefined,
): SteadyTime {
  let reading: Reading | undefined;
  let lead = noLead(0);
  const isGoingOnAt = goingOnOf(video);
  const now = (): number => {
    const wall = wallMs();
    const time = video.currentTime;
    const isGoingOn = isGoingOnAt(time, wall);
    const from = isGoingOn && reading?.rate === video.playbackRate ? reading : undefined;
    const counted = countedFrom(from, wall);
    const isTaken =
      from === undefined ||
      counted === undefined ||
      time > counted ||
      counted - time > mostApartSeconds;
    if (isTaken) {
      reading = { time, wallMs: wall, rate: video.playbackRate, isGoingOn };
      lead = noLead(wall);
      return time;
    }
    const led = ledBy(lead, counted - time, wall);
    lead = led.lead;
    reading = { ...from, time: from.time - led.back };
    return counted - led.back;
  };
  const onParting = (): void => {
    reading = undefined;
  };
  const onTimeUpdate = (): void => {
    const counted = countedFrom(reading, wallMs());
    if (counted !== undefined && now() - counted > toldAheadSeconds) {
      onAhead();
    }
  };
  for (const name of timePartingEvents) {
    video.addEventListener(name, onParting);
  }
  video.addEventListener("timeupdate", onTimeUpdate);
  return {
    now,
    stop: () => {
      for (const name of timePartingEvents) {
        video.removeEventListener(name, onParting);
      }
      video.removeEventListener("timeupdate", onTimeUpdate);
    },
  };
}
