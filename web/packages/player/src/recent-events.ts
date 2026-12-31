// SPDX-License-Identifier: MPL-2.0

import { firstCharacters } from "@orpheum/sdk/characters";

/**
 * The player's recent events, kept for each video: its plays, pauses, waits and seeks, its qualities
 * and sounds begun, its buffers flushed and run full, its sound gone quiet or holed and its volume
 * changed. A stall of its page's main thread names its last few (main-thread.ts), and its viewer's
 * opening of Report a problem carries its last minute (D898 §4).
 */

/** How far back a problem report looks: the minute before it is opened (D898 §4). */
export const recentEventsKeptMs = 60_000;

/**
 * The most of a video's events kept, the latest: a minute of a busy player is some tens of events,
 * and the core takes as many with a problem report (ReportOpenedBody's recentEvents).
 */
export const recentEventsMost = 100;

/** The longest an event's text is kept, as the core keeps it (recentEventMostRunes in report.go). */
export const recentEventMost = 200;

/** One of a video's events: when, on the clock it was told by, and what. */
export interface PlayerEvent {
  readonly happenedMonoMs: number;
  readonly text: string;
}

const eventsByVideo = new WeakMap<object, PlayerEvent[]>();

/** Keeps text as video's latest event, at nowMs, performance.now's clock where unsaid. */
export function rememberPlayerEvent(
  video: object,
  text: string,
  nowMs: number = performance.now(),
): void {
  const events = eventsByVideo.get(video) ?? [];
  events.push({ happenedMonoMs: nowMs, text: firstCharacters(text, recentEventMost) });
  events.splice(0, events.length - recentEventsMost);
  eventsByVideo.set(video, events);
}

/** Video's events kept, oldest first. */
export function playerEventsOf(video: object): readonly PlayerEvent[] {
  return eventsByVideo.get(video) ?? [];
}

/**
 * Video's events of the recentEventsKeptMs before nowMs, oldest first, each with how long before
 * nowMs it was: "seek to 57.0 s -4.2 s".
 */
export function lastMinuteOf(video: object, nowMs: number = performance.now()): string[] {
  return playerEventsOf(video)
    .filter((event) => nowMs - event.happenedMonoMs <= recentEventsKeptMs)
    .map((event) => `${event.text} -${((nowMs - event.happenedMonoMs) / 1000).toFixed(1)} s`);
}
